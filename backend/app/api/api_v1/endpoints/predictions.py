from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api import deps
from app.models.user import User
from app.models.prediction import Prediction
from app.schemas.prediction import (
    PredictionCreate,
    PredictionResponse,
    PredictionUpdate,
    PredictionList
)
from app.services.ml_service import MLService

router = APIRouter()
ml_service = MLService()

@router.post("/", response_model=PredictionResponse)
def create_prediction(
    *,
    db: Session = Depends(deps.get_db),
    prediction_in: PredictionCreate,
    current_user: User = Depends(deps.get_current_user)
) -> Prediction:
    """
    Create new prediction.
    """
    # Get prediction from ML model
    prediction_result = ml_service.predict(prediction_in.dict())
    
    # Create prediction record
    prediction = Prediction(
        user_id=current_user.id,
        **prediction_in.dict(),
        **prediction_result
    )
    db.add(prediction)
    db.commit()
    db.refresh(prediction)
    return prediction

@router.get("/", response_model=List[PredictionList])
def read_predictions(
    db: Session = Depends(deps.get_db),
    skip: int = 0,
    limit: int = 100,
    current_user: User = Depends(deps.get_current_user)
) -> List[Prediction]:
    """
    Retrieve predictions.
    """
    predictions = db.query(Prediction).filter(
        Prediction.user_id == current_user.id
    ).offset(skip).limit(limit).all()
    return predictions

@router.get("/{prediction_id}", response_model=PredictionResponse)
def read_prediction(
    *,
    db: Session = Depends(deps.get_db),
    prediction_id: int,
    current_user: User = Depends(deps.get_current_user)
) -> Prediction:
    """
    Get prediction by ID.
    """
    prediction = db.query(Prediction).filter(
        Prediction.id == prediction_id,
        Prediction.user_id == current_user.id
    ).first()
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    return prediction

@router.delete("/{prediction_id}", response_model=PredictionResponse)
def delete_prediction(
    *,
    db: Session = Depends(deps.get_db),
    prediction_id: int,
    current_user: User = Depends(deps.get_current_user)
) -> Prediction:
    """
    Delete prediction.
    """
    prediction = db.query(Prediction).filter(
        Prediction.id == prediction_id,
        Prediction.user_id == current_user.id
    ).first()
    if not prediction:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prediction not found"
        )
    db.delete(prediction)
    db.commit()
    return prediction 