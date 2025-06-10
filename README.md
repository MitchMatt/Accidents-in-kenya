# Kenya Accident Prediction System

A comprehensive web and mobile application for predicting and analyzing road accidents in Kenya.

## Project Structure

```
accidents-in-kenya/
├── backend/                 # FastAPI backend
│   ├── app/
│   │   ├── api/            # API endpoints
│   │   ├── core/           # Core functionality
│   │   ├── models/         # Database models
│   │   └── services/       # Business logic
│   ├── tests/              # Backend tests
│   └── requirements.txt    # Python dependencies
├── frontend/               # React web application
│   ├── src/
│   │   ├── components/     # React components
│   │   ├── pages/         # Page components
│   │   ├── services/      # API services
│   │   └── utils/         # Utility functions
│   └── package.json       # Node.js dependencies
├── mobile/                # React Native mobile app
│   ├── src/
│   │   ├── components/    # React Native components
│   │   ├── screens/       # Screen components
│   │   ├── services/      # API services
│   │   └── utils/         # Utility functions
│   └── package.json      # Node.js dependencies
└── ml_models/            # Machine learning models
    ├── models/           # Trained models
    └── notebooks/        # Jupyter notebooks
```

## Features

- Real-time accident prediction using machine learning
- Interactive maps showing accident hotspots
- Historical accident data analysis
- User authentication and profiles
- Admin dashboard for data management
- Mobile app with push notifications
- API for third-party integrations

## Setup Instructions

### Backend Setup

1. Create a virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

2. Install dependencies:
```bash
cd backend
pip install -r requirements.txt
```

3. Set up environment variables:
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. Run the development server:
```bash
uvicorn app.main:app --reload
```

### Frontend Setup

1. Install dependencies:
```bash
cd frontend
npm install
```

2. Start the development server:
```bash
npm start
```

### Mobile App Setup

1. Install dependencies:
```bash
cd mobile
npm install
```

2. Start the development server:
```bash
# For iOS
npm run ios

# For Android
npm run android
```

## API Documentation

The API documentation is available at `/docs` when running the backend server.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.


