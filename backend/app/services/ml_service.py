import pickle
import numpy as np
from typing import Dict, Any
from app.core.config import settings

class MLService:
    def __init__(self):
        self.model = None
        self.scaler = None
        self._load_model()
        self._load_scaler()

    def _load_model(self):
        """Load the trained model from disk."""
        try:
            with open(settings.MODEL_PATH, 'rb') as f:
                self.model = pickle.load(f)
        except Exception as e:
            raise Exception(f"Error loading model: {str(e)}")

    def _load_scaler(self):
        """Load the scaler from disk."""
        try:
            with open(settings.SCALER_PATH, 'rb') as f:
                self.scaler = pickle.load(f)
        except Exception as e:
            raise Exception(f"Error loading scaler: {str(e)}")

    def _preprocess_features(self, features: Dict[str, Any]) -> np.ndarray:
        """
        Preprocess input features to match model requirements.
        This should be customized based on your model's requirements.
        """
        # Extract and transform features
        # This is a placeholder - modify according to your model's requirements
        feature_vector = np.array([
            features['latitude'],
            features['longitude'],
            # Add more feature transformations here
        ]).reshape(1, -1)
        
        # Scale features
        if self.scaler:
            feature_vector = self.scaler.transform(feature_vector)
        
        return feature_vector

    def _get_risk_level(self, probability: float) -> str:
        """Convert probability to risk level."""
        if probability >= 0.7:
            return "High"
        elif probability >= 0.4:
            return "Medium"
        return "Low"

    def predict(self, features: Dict[str, Any]) -> Dict[str, Any]:
        """
        Make a prediction using the loaded model.
        Returns prediction results including probability and risk level.
        """
        if not self.model:
            raise Exception("Model not loaded")

        # Preprocess features
        X = self._preprocess_features(features)
        
        # Get prediction probability
        probability = float(self.model.predict_proba(X)[0][1])
        
        # Calculate risk level and confidence
        risk_level = self._get_risk_level(probability)
        confidence_score = abs(probability - 0.5) * 2  # Convert to 0-1 scale
        
        return {
            "fatality_probability": probability,
            "risk_level": risk_level,
            "confidence_score": confidence_score
        } 