#!/usr/bin/env bash
# deploy-ncaa.sh — build, push, and force-redeploy the ncaa-bracket ECS service
set -euo pipefail

AWS_REGION="${AWS_REGION:-us-east-1}"
CLUSTER="${CLUSTER:-puzzleboss}"
SERVICE="${SERVICE:-ncaa}"
HEALTH_URL="${HEALTH_URL:-https://bracket.massaveunix.com/bracket/health}"

# ── Resolve ECR URL ──────────────────────────────────────────────────────────
INFRA_DIR="${INFRA_DIR:-../puzzleboss2-infra/terraform}"
ECR_URL="${ECR_URL:-}"

if [ -z "$ECR_URL" ]; then
  ECR_URL=$(terraform -chdir="$INFRA_DIR" output -raw ncaa_ecr_url 2>/dev/null || true)
fi

if [ -z "$ECR_URL" ]; then
  echo "ERROR: Could not get ECR URL. Set ECR_URL env var or run from next to puzzleboss2-infra."
  exit 1
fi

echo "==> ECR: $ECR_URL"

# ── Build & push ─────────────────────────────────────────────────────────────
echo "==> Logging in to ECR…"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_URL" 2>&1 | grep -v "^$"

echo "==> Building image (ARM64)…"
docker buildx build \
  --platform linux/arm64 \
  --tag "$ECR_URL:latest" \
  --push \
  .

# ── Resolve latest task definition ───────────────────────────────────────────
TASK_FAMILY="${CLUSTER}-${SERVICE}"
LATEST_TASKDEF=$(aws ecs describe-task-definition \
  --task-definition "$TASK_FAMILY" \
  --region "$AWS_REGION" \
  --query 'taskDefinition.taskDefinitionArn' \
  --output text)
echo "==> Task definition: $LATEST_TASKDEF"

# ── Deploy ───────────────────────────────────────────────────────────────────
echo "==> Starting deployment…"
DEPLOY_ID=$(aws ecs update-service \
  --cluster "$CLUSTER" \
  --service "$SERVICE" \
  --task-definition "$LATEST_TASKDEF" \
  --force-new-deployment \
  --region "$AWS_REGION" \
  --query 'service.deployments[0].id' \
  --output text)
echo "    deployment id: $DEPLOY_ID"

# ── Wait for stable ───────────────────────────────────────────────────────────
echo "==> Waiting for service to stabilize (up to 5 min)…"
if aws ecs wait services-stable \
  --cluster "$CLUSTER" \
  --services "$SERVICE" \
  --region "$AWS_REGION"; then
  echo "    Service stable."
else
  echo "ERROR: Service did not stabilize. Check ECS console for failures."
  aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --region "$AWS_REGION" \
    --query 'services[0].events[:5][].message' --output text
  exit 1
fi

# ── Smoke test ────────────────────────────────────────────────────────────────
echo "==> Smoke testing ${HEALTH_URL}..."
for i in 1 2 3; do
  STATUS=$(curl -sf -o /dev/null -w "%{http_code}" "$HEALTH_URL" 2>/dev/null || echo "000")
  if [ "$STATUS" = "200" ]; then
    echo "    HTTP $STATUS — healthy."
    break
  fi
  echo "    HTTP $STATUS — retrying ($i/3)…"
  sleep 5
  if [ "$i" = "3" ]; then
    echo "ERROR: Health check failed after 3 attempts."
    exit 1
  fi
done

echo "==> Deploy complete."
