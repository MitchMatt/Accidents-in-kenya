from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.api.api_v1.api import api_router

app = FastAPI(
    title="Kenya Accident Prediction API",
    description="API for predicting and analyzing road accidents in Kenya",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API router
app.include_router(api_router, prefix="/api/v1")

@app.get("/")
async def root():
    return JSONResponse(
        content={
            "message": "Welcome to Kenya Accident Prediction API",
            "version": "1.0.0",
            "docs_url": "/docs",
        }
    )

@app.get("/health")
async def health_check():
    return {"status": "healthy"} 