variable "region" {
  type    = string
  default = "us-east-1"
}
variable "env" {
  type    = string
  default = "prod"
}
variable "image_web" {
  description = "Next.js web image (Dockerfile target web)"
  type        = string
}
variable "image_worker" {
  description = "Worker and migrations image (Dockerfile target worker)"
  type        = string
}
variable "certificate_arn" {
  type = string
}
variable "app_url" {
  description = "Public URL, e.g. https://app.example.com"
  type        = string
}
variable "worker_min" {
  type    = number
  default = 1
}
variable "worker_max" {
  type    = number
  default = 6
}
