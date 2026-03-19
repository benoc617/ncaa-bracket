#!/usr/bin/env bash
# deploy-ncaa.sh — build, push, and force-redeploy the ncaa-bracket ECS service
set -euo pipefail

AWS_REGION="${AWS_REGION:-us-east-1}"
CLUSTER="${CLUSTER:-puzzleboss}"
SERVICE="${SERVICE:-ncaa}"

# Get ECR URL from Terraform output (run from infra repo)
INFRA_DIR="${INFRA_DIR:-../puzzleboss2-infra/terraform}"

ECR_URL=$(terraform -chdir="$INFRA_DIR" output -raw ncaa_ecr_url 2>/dev/null || true)

if [ -z "$ECR_URL" ]; then
  echo "ERROR: Could not get ECR URL from Terraform output."
  echo "       Set INFRA_DIR or ECR_URL manually, or run from puzzleboss2-infra."
  echo "       export ECR_URL=<your-ecr-url>"
  exit 1
fi

echo "==> ECR: $ECR_URL"
echo "==> Logging in to ECR…"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_URL"

echo "==> Building image (ARM64)…"
docker buildx build \
  --platform linux/arm64 \
  --tag "$ECR_URL:latest" \
  --push \
  .

echo "==> Forcing ECS redeployment…"
aws ecs update-service \
  --cluster "$CLUSTER" \
  --service "$SERVICE" \
  --force-new-deployment \
  --region "$AWS_REGION" \
  --output json \
  | python3 -c "import sys,json; s=json.load(sys.stdin)['service']; print(f\"  status: {s['status']}, running: {s['runningCount']}, desired: {s['desiredCount']}\")"

echo "==> Done. Monitor at:"
echo "    aws ecs describe-services --cluster $CLUSTER --services $SERVICE --region $AWS_REGION"
