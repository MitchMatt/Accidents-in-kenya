# Deployment Guide

This guide provides instructions for deploying the Kenya Accident Prediction System.

## Prerequisites

1. Cloud Platform Account (AWS, Google Cloud, or DigitalOcean)
2. Domain Name (optional)
3. SSL Certificate (recommended)
4. Docker and Docker Compose installed locally
5. Git installed locally

## Deployment Options

### Option 1: Cloud Platform Deployment (Recommended)

#### Backend Deployment (AWS EC2)

1. Launch an EC2 instance:
   ```bash
   # SSH into your instance
   ssh -i your-key.pem ubuntu@your-instance-ip

   # Install Docker and Docker Compose
   sudo apt-get update
   sudo apt-get install docker.io docker-compose

   # Clone the repository
   git clone https://github.com/your-username/accidents-in-kenya.git
   cd accidents-in-kenya
   ```

2. Set up environment variables:
   ```bash
   # Create production environment file
   cp backend/.env.example backend/.env.production
   # Edit the file with your production values
   nano backend/.env.production
   ```

3. Deploy using Docker Compose:
   ```bash
   # Build and start the services
   docker-compose -f docker-compose.prod.yml up -d
   ```

#### Frontend Deployment (Vercel)

1. Install Vercel CLI:
   ```bash
   npm install -g vercel
   ```

2. Deploy to Vercel:
   ```bash
   cd frontend
   vercel
   ```

3. Configure environment variables in Vercel dashboard:
   - `REACT_APP_API_URL`: Your backend API URL

### Option 2: Manual Deployment

#### Backend Deployment

1. Set up a server (Ubuntu recommended):
   ```bash
   # Install system dependencies
   sudo apt-get update
   sudo apt-get install python3.9 python3.9-venv postgresql nginx

   # Create virtual environment
   python3.9 -m venv venv
   source venv/bin/activate

   # Install dependencies
   pip install -r requirements.txt

   # Set up PostgreSQL
   sudo -u postgres psql
   CREATE DATABASE accidents_db;
   CREATE USER your_user WITH PASSWORD 'your_password';
   GRANT ALL PRIVILEGES ON DATABASE accidents_db TO your_user;
   ```

2. Configure Nginx:
   ```bash
   # Create Nginx configuration
   sudo nano /etc/nginx/sites-available/accidents-api
   
   # Add the following configuration:
   server {
       listen 80;
       server_name api.your-domain.com;

       location / {
           proxy_pass http://localhost:8000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
       }
   }

   # Enable the site
   sudo ln -s /etc/nginx/sites-available/accidents-api /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl restart nginx
   ```

3. Set up SSL with Let's Encrypt:
   ```bash
   sudo apt-get install certbot python3-certbot-nginx
   sudo certbot --nginx -d api.your-domain.com
   ```

#### Frontend Deployment

1. Build the frontend:
   ```bash
   cd frontend
   npm install
   npm run build
   ```

2. Deploy to a static hosting service:
   - Netlify
   - Vercel
   - AWS S3 + CloudFront
   - GitHub Pages

## Database Setup

1. Create a managed PostgreSQL database:
   - AWS RDS
   - Google Cloud SQL
   - DigitalOcean Managed Databases

2. Update the backend environment variables with the database connection details.

## ML Models Deployment

1. Upload ML models to cloud storage:
   - AWS S3
   - Google Cloud Storage
   - DigitalOcean Spaces

2. Update the backend environment variables with the model paths.

## Monitoring and Maintenance

1. Set up monitoring:
   - AWS CloudWatch
   - Google Cloud Monitoring
   - Prometheus + Grafana

2. Regular maintenance tasks:
   ```bash
   # Update dependencies
   pip install --upgrade -r requirements.txt
   npm update

   # Database backups
   pg_dump -U your_user accidents_db > backup.sql

   # Log rotation
   sudo logrotate -f /etc/logrotate.d/accidents-api
   ```

## Security Considerations

1. Update all passwords and secrets in production
2. Enable HTTPS for all services
3. Set up proper firewall rules
4. Regular security updates
5. Database backups
6. Monitor application logs

## Scaling Considerations

1. Use a load balancer for the backend
2. Set up auto-scaling groups
3. Use a CDN for static assets
4. Implement database replication
5. Use Redis for caching

## Troubleshooting

1. Check application logs:
   ```bash
   # Backend logs
   docker-compose logs backend

   # Frontend logs
   docker-compose logs frontend

   # Database logs
   docker-compose logs db
   ```

2. Common issues:
   - Database connection issues: Check credentials and network
   - API errors: Check backend logs
   - Frontend build issues: Check node version and dependencies
   - SSL issues: Check certificate validity

## Backup and Recovery

1. Database backups:
   ```bash
   # Create backup
   pg_dump -U your_user accidents_db > backup.sql

   # Restore backup
   psql -U your_user accidents_db < backup.sql
   ```

2. Application backups:
   - Version control (Git)
   - Docker images
   - Environment configurations

## Support

For deployment support, contact:
- Email: your-email@domain.com
- GitHub Issues: https://github.com/your-username/accidents-in-kenya/issues 