#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Function to print status
print_status() {
    echo -e "${GREEN}[+] $1${NC}"
}

print_error() {
    echo -e "${RED}[!] $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}[!] $1${NC}"
}

# Check if AWS CLI is installed
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed. Please install it first."
    exit 1
fi

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    print_error "Docker is not installed. Please install it first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    print_error "Docker Compose is not installed. Please install it first."
    exit 1
fi

# Create production environment file if it doesn't exist
if [ ! -f backend/.env.production ]; then
    print_status "Creating production environment file..."
    cp backend/.env.example backend/.env.production
    print_warning "Please edit backend/.env.production with your production values"
    exit 1
fi

# Load environment variables
print_status "Loading environment variables..."
source backend/.env.production

# Create S3 bucket for ML models
print_status "Creating S3 bucket for ML models..."
BUCKET_NAME="accidents-kenya-ml-models-$(date +%s)"
aws s3 mb s3://$BUCKET_NAME

# Upload ML models to S3
print_status "Uploading ML models to S3..."
aws s3 cp ml_models/models/random_forest_model_v1.0.pkl s3://$BUCKET_NAME/
aws s3 cp ml_models/models/scaler_v1.0.pkl s3://$BUCKET_NAME/

# Create RDS instance
print_status "Creating RDS instance..."
aws rds create-db-instance \
    --db-instance-identifier accidents-db \
    --db-instance-class db.t3.micro \
    --engine postgres \
    --master-username $POSTGRES_USER \
    --master-user-password $POSTGRES_PASSWORD \
    --allocated-storage 20 \
    --db-name $POSTGRES_DB

# Wait for RDS instance to be available
print_status "Waiting for RDS instance to be available..."
aws rds wait db-instance-available --db-instance-identifier accidents-db

# Get RDS endpoint
RDS_ENDPOINT=$(aws rds describe-db-instances \
    --db-instance-identifier accidents-db \
    --query 'DBInstances[0].Endpoint.Address' \
    --output text)

# Update environment variables with RDS endpoint
sed -i "s|POSTGRES_SERVER=.*|POSTGRES_SERVER=$RDS_ENDPOINT|" backend/.env.production

# Create EC2 instance
print_status "Creating EC2 instance..."
INSTANCE_ID=$(aws ec2 run-instances \
    --image-id ami-0c55b159cbfafe1f0 \
    --instance-type t2.micro \
    --key-name your-key-name \
    --security-group-ids your-security-group \
    --user-data file://ec2-user-data.sh \
    --query 'Instances[0].InstanceId' \
    --output text)

# Wait for EC2 instance to be running
print_status "Waiting for EC2 instance to be running..."
aws ec2 wait instance-running --instance-ids $INSTANCE_ID

# Get EC2 public IP
EC2_IP=$(aws ec2 describe-instances \
    --instance-ids $INSTANCE_ID \
    --query 'Reservations[0].Instances[0].PublicIpAddress' \
    --output text)

# Update environment variables with EC2 IP
sed -i "s|API_URL=.*|API_URL=http://$EC2_IP|" frontend/.env.production

# Deploy frontend to Vercel
print_status "Deploying frontend to Vercel..."
cd frontend
vercel --prod

# Print deployment information
print_status "Deployment completed!"
echo "Backend URL: http://$EC2_IP"
echo "Database Endpoint: $RDS_ENDPOINT"
echo "ML Models Bucket: $BUCKET_NAME"
echo "Frontend URL: (Check Vercel deployment output)"

# Print next steps
print_warning "Next steps:"
echo "1. Update DNS records to point to your EC2 instance"
echo "2. Set up SSL certificates using Let's Encrypt"
echo "3. Configure monitoring and alerts"
echo "4. Set up database backups"
echo "5. Test the application thoroughly" 