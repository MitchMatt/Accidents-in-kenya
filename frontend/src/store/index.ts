import { configureStore } from '@reduxjs/toolkit';
import predictionReducer from './slices/predictionSlice';
import authReducer from './slices/authSlice';

export const store = configureStore({
  reducer: {
    prediction: predictionReducer,
    auth: authReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch; 