You are a senior backend architect and DevOps engineer.

Help me build a complete event-driven restaurant ordering system using:

* Frontend: Next.js (App Router)
* Backend microservices: Node.js + Express
* Message Broker: RabbitMQ
* Database: MongoDB
* Containerization: Docker + Docker Compose

System Requirements:

1. The frontend shows a static menu:

   * Rice: 120
   * Chicken: 150
   * Roti: 10
   * Paneer: 50

2. User flow:

   * User selects items and places an order
   * Frontend sends order to an API (only entry point)
   * Backend publishes an event "ORDER_CREATED"

3. Event-driven flow using RabbitMQ:

   * Ingestion Service:

     * Receives order via REST
     * Publishes "ORDER_CREATED"

   * Cook Service:

     * Subscribes to "ORDER_CREATED"
     * Simulates cooking
     * Publishes "ORDER_COOKED"

   * Serving Service:

     * Subscribes to "ORDER_COOKED"
     * Publishes "ORDER_SERVED"

   * Payment Service:

     * Subscribes to "ORDER_SERVED"
     * Calculates total
     * Publishes "PAYMENT_REQUESTED"

   * Frontend listens/polls for payment request

     * User clicks "Pay"
     * Backend publishes "PAYMENT_COMPLETED"

   * Order Service:

     * Subscribes to "PAYMENT_COMPLETED"
     * Stores order in MongoDB

4. Technical constraints:

   * Each service must be isolated (separate folder)
   * Use RabbitMQ queues and exchanges properly
   * Use JSON messages with clear schema
   * Add retry handling (basic)
   * Add logging for each event

5. Docker setup:

   * One docker-compose.yml
   * Services:

     * rabbitmq
     * mongodb
     * ingestion-service
     * cook-service
     * serving-service
     * payment-service
   * Keep memory usage minimal

6. Code expectations:

   * Clean folder structure
   * Environment variables
   * Reusable RabbitMQ connection utility
   * Simple but production-like structure

7. Deliverables:

   * Full project structure
   * Step-by-step implementation
   * Code for each service
   * Docker setup
   * How to run locally

Important:

* Do NOT over-engineer
* Keep it simple but correct
* Explain why each service exists
* Follow real-world event-driven architecture patterns
........
note this is for my learning purpose i am doing practicle of my theories i know till now. So use comments to explen me every thing