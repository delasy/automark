output "queue_names" {
  description = "Map of queue name suffix to the created queue's full name. Terraform owns the queue; wrangler owns its producers and consumers and refers to it by this name."
  value       = { for suffix, queue in cloudflare_queue.this : suffix => queue.queue_name }
}
