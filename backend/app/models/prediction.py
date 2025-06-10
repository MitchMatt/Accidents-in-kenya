from sqlalchemy import Column, Integer, Float, String, ForeignKey, JSON, DateTime
from sqlalchemy.orm import relationship
from app.models.base import Base

class Prediction(Base):
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("user.id"), nullable=False)
    
    # Input features
    location = Column(String, nullable=False)  # Location name
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    time_of_day = Column(DateTime, nullable=False)
    weather_conditions = Column(String, nullable=False)
    road_conditions = Column(String, nullable=False)
    vehicle_type = Column(String, nullable=False)
    additional_features = Column(JSON)  # For any extra features
    
    # Prediction results
    fatality_probability = Column(Float, nullable=False)
    risk_level = Column(String, nullable=False)  # High, Medium, Low
    confidence_score = Column(Float, nullable=False)
    
    # Relationships
    user = relationship("User", back_populates="predictions")
    
    def __repr__(self):
        return f"<Prediction {self.id} - {self.location}>" 