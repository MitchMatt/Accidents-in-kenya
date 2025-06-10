import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';
import { RootState } from '../store';

interface PredictionState {
  prediction: any | null;
  loading: boolean;
  error: string | null;
}

const initialState: PredictionState = {
  prediction: null,
  loading: false,
  error: null,
};

export const createPrediction = createAsyncThunk(
  'prediction/create',
  async (predictionData: any, { rejectWithValue }) => {
    try {
      const response = await axios.post('/api/v1/predictions', predictionData);
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.detail || 'Failed to create prediction');
    }
  }
);

const predictionSlice = createSlice({
  name: 'prediction',
  initialState,
  reducers: {
    clearPrediction: (state) => {
      state.prediction = null;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(createPrediction.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(createPrediction.fulfilled, (state, action) => {
        state.loading = false;
        state.prediction = action.payload;
      })
      .addCase(createPrediction.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const { clearPrediction } = predictionSlice.actions;

export const selectPrediction = (state: RootState) => state.prediction.prediction;
export const selectPredictionLoading = (state: RootState) => state.prediction.loading;
export const selectPredictionError = (state: RootState) => state.prediction.error;

export default predictionSlice.reducer; 