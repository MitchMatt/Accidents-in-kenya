#!/bin/bash

# Update system packages
apt-get update
apt-get upgrade -y

# Install Docker
apt-get install -y apt-transport-https ca-certificates curl software-properties-common
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | apt-key add -
add-apt-repository "deb [arch=amd64] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable"
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io

# Install Docker Compose
curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
chmod +x /usr/local/bin/docker-compose

# Create application directory
mkdir -p /opt/accidents-kenya
cd /opt/accidents-kenya

# Clone repository (replace with your actual repository URL)
git clone https://github.com/yourusername/accidents-kenya.git .

# Copy production environment file
cp backend/.env.production backend/.env

# Start the application using Docker Compose
cd /opt/accidents-kenya
docker-compose -f docker-compose.prod.yml up -d

# Install and configure Nginx
apt-get install -y nginx
cat > /etc/nginx/sites-available/accidents-kenya << 'EOL'
server {
    listen 80;
    server_name _;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    location /api {
        proxy_pass http://localhost:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
EOL

# Enable the site
ln -s /etc/nginx/sites-available/accidents-kenya /etc/nginx/sites-enabled/
rm /etc/nginx/sites-enabled/default

# Restart Nginx
systemctl restart nginx

# Install AWS CLI
apt-get install -y awscli

# Set up log rotation
cat > /etc/logrotate.d/accidents-kenya << 'EOL'
/opt/accidents-kenya/logs/*.log {
    daily
    missingok
    rotate 14
    compress
    delaycompress
    notifempty
    create 0640 www-data www-data
    sharedscripts
    postrotate
        systemctl reload nginx
    endscript
}
EOL

# Create logs directory
mkdir -p /opt/accidents-kenya/logs
chown -R www-data:www-data /opt/accidents-kenya/logs

# Set up monitoring
apt-get install -y prometheus-node-exporter

# Set up automatic security updates
apt-get install -y unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades

# Create a systemd service for the application
cat > /etc/systemd/system/accidents-kenya.service << 'EOL'
[Unit]
Description=Accidents Kenya Application
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/accidents-kenya
ExecStart=/usr/local/bin/docker-compose -f docker-compose.prod.yml up -d
ExecStop=/usr/local/bin/docker-compose -f docker-compose.prod.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
EOL

# Enable and start the service
systemctl enable accidents-kenya
systemctl start accidents-kenya

# Set up daily backups
cat > /usr/local/bin/backup-accidents-kenya.sh << 'EOL'
#!/bin/bash
BACKUP_DIR="/opt/accidents-kenya/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/backup_$TIMESTAMP.sql"

# Create backup directory if it doesn't exist
mkdir -p $BACKUP_DIR

# Backup database
docker-compose -f /opt/accidents-kenya/docker-compose.prod.yml exec -T db pg_dump -U $POSTGRES_USER $POSTGRES_DB > $BACKUP_FILE

# Compress backup
gzip $BACKUP_FILE

# Upload to S3
aws s3 cp "${BACKUP_FILE}.gz" "s3://accidents-kenya-backups/"

# Delete backups older than 30 days
find $BACKUP_DIR -type f -name "backup_*.sql.gz" -mtime +30 -delete
EOL

chmod +x /usr/local/bin/backup-accidents-kenya.sh

# Add backup job to crontab
(crontab -l 2>/dev/null; echo "0 0 * * * /usr/local/bin/backup-accidents-kenya.sh") | crontab -

# Print completion message
echo "EC2 instance setup completed!" 