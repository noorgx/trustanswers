resource "aws_ecs_cluster" "main" {
  name = "ta-${var.env}"
  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ta/${var.env}"
  retention_in_days = 30
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "ta-exec-${var.env}"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Least privilege: only this app's secrets.
resource "aws_iam_role_policy" "secrets" {
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = [aws_secretsmanager_secret.app.arn]
    }]
  })
}

locals {
  env = [
    { name = "NODE_ENV", value = "production" },
    { name = "APP_URL", value = var.app_url },
    { name = "BETTER_AUTH_URL", value = var.app_url },
    { name = "AI_PROVIDER", value = "anthropic" },
    { name = "AI_MODEL", value = "claude-opus-5-5" },
    { name = "EMBEDDING_BASE_URL", value = "http://127.0.0.1:11434/v1" },
  ]
  secret_names = ["DATABASE_URL", "BETTER_AUTH_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "POSTHOG_KEY"]
  secrets      = [for n in local.secret_names : { name = n, valueFrom = "${aws_secretsmanager_secret.app.arn}:${n}::" }]
  log = {
    logDriver = "awslogs"
    options = {
      awslogs-group         = aws_cloudwatch_log_group.app.name
      awslogs-region        = var.region
      awslogs-stream-prefix = "ta"
    }
  }
  # Embeddings run in a sidecar next to whoever embeds (web for queries, worker for ingest).
  embeddings = {
    name             = "embeddings"
    image            = "ollama/ollama:latest"
    essential        = true
    portMappings     = [{ containerPort = 11434 }]
    entryPoint       = ["/bin/sh", "-c", "ollama serve & sleep 3 && ollama pull qwen3-embedding:0.6b && wait"]
    logConfiguration = local.log
  }
}

resource "aws_ecs_task_definition" "web" {
  family                   = "ta-web-${var.env}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 3072
  execution_role_arn       = aws_iam_role.execution.arn
  container_definitions = jsonencode([
    {
      name             = "web"
      image            = var.image_web
      portMappings     = [{ containerPort = 3000 }]
      environment      = local.env
      secrets          = local.secrets
      logConfiguration = local.log
    },
    local.embeddings,
  ])
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "ta-worker-${var.env}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 3072
  execution_role_arn       = aws_iam_role.execution.arn
  container_definitions = jsonencode([
    {
      name             = "worker"
      image            = var.image_worker
      environment      = concat(local.env, [{ name = "ANSWER_CONCURRENCY", value = "8" }])
      secrets          = local.secrets
      logConfiguration = local.log
      stopTimeout      = 30
    },
    local.embeddings,
  ])
}

# One-off task run by the deploy pipeline before the new web and worker versions start.
resource "aws_ecs_task_definition" "migrate" {
  family                   = "ta-migrate-${var.env}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn
  container_definitions = jsonencode([{
    name             = "migrate"
    image            = var.image_worker
    command          = ["node", "dist/migrate.mjs"]
    secrets          = local.secrets
    logConfiguration = local.log
  }])
}

resource "aws_ecs_service" "web" {
  name            = "web"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.web.arn
  desired_count   = 2
  launch_type     = "FARGATE"
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets         = module.vpc.private_subnets
    security_groups = [aws_security_group.app.id]
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.web.arn
    container_name   = "web"
    container_port   = 3000
  }
}

resource "aws_ecs_service" "worker" {
  name            = "worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.worker_min
  launch_type     = "FARGATE"
  network_configuration {
    subnets         = module.vpc.private_subnets
    security_groups = [aws_security_group.app.id]
  }
}

# Workers scale on CPU: drafting waits on the model API, ingest embeds in the sidecar.
resource "aws_appautoscaling_target" "worker" {
  service_namespace  = "ecs"
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.worker.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  min_capacity       = var.worker_min
  max_capacity       = var.worker_max
}

resource "aws_appautoscaling_policy" "worker_cpu" {
  name               = "ta-worker-cpu-${var.env}"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.worker.service_namespace
  resource_id        = aws_appautoscaling_target.worker.resource_id
  scalable_dimension = aws_appautoscaling_target.worker.scalable_dimension
  target_tracking_scaling_policy_configuration {
    target_value = 60
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}
