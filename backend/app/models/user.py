from sqlalchemy import Boolean, Column, String, Integer
from sqlalchemy.orm import relationship
from app.models.base import Base

class User(Base):
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String)
    is_active = Column(Boolean, default=True)
    is_superuser = Column(Boolean, default=False)
    
    # Relationships
    predictions = relationship("Prediction", back_populates="user")
    
    def __repr__(self):
        return f"<User {self.email}>" 