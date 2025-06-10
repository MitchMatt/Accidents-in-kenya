import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import axios from 'axios';
import { RootState } from '../index';

// Define the prediction payload type (adjust as needed)
export interface PredictionPayload {
  // Example fields (update as per your backend API)
  latitude: number;
  longitude: number;
  // (add other fields as required)
}

// Define the prediction response type (adjust as needed)
export interface PredictionResponse {
  prediction: number;
  risk_level: string;
  fatality_probability: number;
  confidence_score: number;
  // (add other fields as required)
}

// Define the prediction state slice
export interface PredictionState {
  loading: boolean;
  error: string | null;
  prediction: PredictionResponse | null;
}

const initialState: PredictionState = { loading: false, error: null, prediction: null };

// Async thunk to create a prediction (adjust the endpoint as needed)
export const createPrediction = createAsyncThunk<PredictionResponse, PredictionPayload, { rejectValue: string }>(
  'prediction/create',
  async (payload, { rejectWithValue }) => {
    try {
      const { data } = await axios.post<PredictionResponse>('/api/predictions', payload);
      return data;
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

const predictionSlice = createSlice({
  name: 'prediction',
  initialState,
  reducers: {},
  extraReducers (builder) {
    builder
      .addCase(createPrediction.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(createPrediction.fulfilled, (state, action: PayloadAction<PredictionResponse>) => { state.loading = false; state.prediction = action.payload; })
      .addCase(createPrediction.rejected, (state, action) => { state.loading = false; state.error = action.payload ?? 'An error occurred'; });
  }
});

export default predictionSlice.reducer;

export const selectPrediction = (state: RootState) => state.prediction.prediction;
export const selectPredictionLoading = (state: RootState) => state.prediction.loading;
export const selectPredictionError = (state: RootState) => state.prediction.error; 