# Postgres 17 with pgvector (CREATE EXTENSION vector runs in the first migration).
resource "aws_db_parameter_group" "pg17" {
  name   = "ta-pg17-${var.env}"
  family = "postgres17"
  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
}

resource "aws_db_instance" "main" {
  identifier                   = "ta-${var.env}"
  engine                       = "postgres"
  engine_version               = "17"
  instance_class               = "db.t4g.medium"
  allocated_storage            = 20
  max_allocated_storage        = 200
  db_name                      = "trustanswers"
  username                     = "app"
  manage_master_user_password  = true
  parameter_group_name         = aws_db_parameter_group.pg17.name
  db_subnet_group_name         = module.vpc.database_subnet_group_name
  vpc_security_group_ids       = [aws_security_group.db.id]
  multi_az                     = var.env == "prod"
  storage_encrypted            = true
  backup_retention_period      = 14
  deletion_protection          = var.env == "prod"
  skip_final_snapshot          = var.env != "prod"
  performance_insights_enabled = true
}

# DATABASE_URL, BETTER_AUTH_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, ANTHROPIC_API_KEY,
# RESEND_API_KEY, POSTHOG_KEY are set outside Terraform (aws secretsmanager put-secret-value).
resource "aws_secretsmanager_secret" "app" {
  name = "ta/${var.env}/app"
}

resource "aws_ecr_repository" "web" {
  name                 = "trustanswers-web"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_repository" "worker" {
  name                 = "trustanswers-worker"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}
