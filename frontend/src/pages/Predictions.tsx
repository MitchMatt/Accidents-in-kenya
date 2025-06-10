import React, { useState, useRef, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Grid,
  Typography,
  TextField,
  Button,
  MenuItem,
  Alert,
  CircularProgress,
} from '@mui/material';
import { useFormik } from 'formik';
import * as yup from 'yup';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useDispatch, useSelector } from 'react-redux';
import { createPrediction } from '../store/slices/predictionSlice';
import { RootState } from '../store/index';
import L from 'leaflet';
import { useMapEvent } from 'react-leaflet';

const validationSchema = yup.object({
  location: yup.string().required('Location is required'),
  latitude: yup
    .number()
    .required('Latitude is required')
    .min(-4.7, 'Must be within Kenya')
    .max(4.7, 'Must be within Kenya'),
  longitude: yup
    .number()
    .required('Longitude is required')
    .min(33.9, 'Must be within Kenya')
    .max(41.9, 'Must be within Kenya'),
  time_of_day: yup.string().required('Time is required'),
  weather_conditions: yup.string().required('Weather conditions are required'),
  road_conditions: yup.string().required('Road conditions are required'),
  vehicle_type: yup.string().required('Vehicle type is required'),
});

function MapClickHandler({ onClick }: { onClick: (e: any) => void }) {
  useMapEvent('click', onClick);
  return null;
}

const Predictions: React.FC = () => {
  const [mapPosition, setMapPosition] = useState<[number, number]>([-0.0236, 37.9062]); // Kenya center
  const dispatch = useDispatch();
  const { loading, error, prediction } = useSelector(
    (state: RootState) => state.prediction
  );

  const formik = useFormik({
    initialValues: {
      location: '',
      latitude: mapPosition[0],
      longitude: mapPosition[1],
      time_of_day: '',
      weather_conditions: '',
      road_conditions: '',
      vehicle_type: '',
    },
    validationSchema,
    onSubmit: (values) => {
      dispatch(createPrediction(values) as any);
    },
  });

  const mapRef = useRef<L.Map>(null);

  const handleMapClick = (e: any) => {
    const { lat, lng } = e.latlng;
    setMapPosition([lat, lng]);
    formik.setFieldValue('latitude', lat);
    formik.setFieldValue('longitude', lng);
  };

  useEffect(() => {
    const map = mapRef.current;
    if (map) {
      map.on('click', handleMapClick);
    }
    return () => { if (map) { map.off('click', handleMapClick); } };
  }, [handleMapClick]);

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        Accident Prediction
      </Typography>
      
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <form onSubmit={formik.handleSubmit}>
                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      name="location"
                      label="Location"
                      value={formik.values.location}
                      onChange={formik.handleChange}
                      error={formik.touched.location && Boolean(formik.errors.location)}
                      helperText={formik.touched.location && formik.errors.location}
                    />
                  </Grid>
                  
                  <Grid item xs={12}>
                    <Typography variant="subtitle1" gutterBottom>
                      Select Location on Map
                    </Typography>
                    <Box sx={{ height: 300, mb: 2 }}>
                      <MapContainer
                        center={mapPosition}
                        zoom={6}
                        style={{ height: '100%', width: '100%' }}
                      >
                        <MapClickHandler onClick={handleMapClick} />
                        <TileLayer
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        />
                        <Marker position={mapPosition}>
                          <Popup>
                            Selected Location<br />
                            Lat: {mapPosition[0].toFixed(4)}<br />
                            Lng: {mapPosition[1].toFixed(4)}
                          </Popup>
                        </Marker>
                      </MapContainer>
                    </Box>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      name="time_of_day"
                      label="Time of Day"
                      select
                      value={formik.values.time_of_day}
                      onChange={formik.handleChange}
                      error={formik.touched.time_of_day && Boolean(formik.errors.time_of_day)}
                      helperText={formik.touched.time_of_day && formik.errors.time_of_day}
                    >
                      <MenuItem value="morning">Morning (6AM - 12PM)</MenuItem>
                      <MenuItem value="afternoon">Afternoon (12PM - 6PM)</MenuItem>
                      <MenuItem value="evening">Evening (6PM - 12AM)</MenuItem>
                      <MenuItem value="night">Night (12AM - 6AM)</MenuItem>
                    </TextField>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      name="weather_conditions"
                      label="Weather Conditions"
                      select
                      value={formik.values.weather_conditions}
                      onChange={formik.handleChange}
                      error={formik.touched.weather_conditions && Boolean(formik.errors.weather_conditions)}
                      helperText={formik.touched.weather_conditions && formik.errors.weather_conditions}
                    >
                      <MenuItem value="clear">Clear</MenuItem>
                      <MenuItem value="rainy">Rainy</MenuItem>
                      <MenuItem value="foggy">Foggy</MenuItem>
                      <MenuItem value="cloudy">Cloudy</MenuItem>
                    </TextField>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      name="road_conditions"
                      label="Road Conditions"
                      select
                      value={formik.values.road_conditions}
                      onChange={formik.handleChange}
                      error={formik.touched.road_conditions && Boolean(formik.errors.road_conditions)}
                      helperText={formik.touched.road_conditions && formik.errors.road_conditions}
                    >
                      <MenuItem value="dry">Dry</MenuItem>
                      <MenuItem value="wet">Wet</MenuItem>
                      <MenuItem value="icy">Icy</MenuItem>
                      <MenuItem value="rough">Rough</MenuItem>
                    </TextField>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      name="vehicle_type"
                      label="Vehicle Type"
                      select
                      value={formik.values.vehicle_type}
                      onChange={formik.handleChange}
                      error={formik.touched.vehicle_type && Boolean(formik.errors.vehicle_type)}
                      helperText={formik.touched.vehicle_type && formik.errors.vehicle_type}
                    >
                      <MenuItem value="car">Car</MenuItem>
                      <MenuItem value="motorcycle">Motorcycle</MenuItem>
                      <MenuItem value="truck">Truck</MenuItem>
                      <MenuItem value="bus">Bus</MenuItem>
                      <MenuItem value="other">Other</MenuItem>
                    </TextField>
                  </Grid>

                  <Grid item xs={12}>
                    <Button
                      type="submit"
                      variant="contained"
                      color="primary"
                      fullWidth
                      disabled={loading}
                    >
                      {loading ? <CircularProgress size={24} /> : 'Predict Risk'}
                    </Button>
                  </Grid>
                </Grid>
              </form>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {prediction && (
            <Card>
              <CardContent>
                <Typography variant="h5" gutterBottom>
                  Prediction Results
                </Typography>
                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <Typography variant="subtitle1">
                      Risk Level: {prediction.risk_level}
                    </Typography>
                    <Typography variant="body1" color="text.secondary">
                      Fatality Probability: {(prediction.fatality_probability * 100).toFixed(1)}%
                    </Typography>
                    <Typography variant="body1" color="text.secondary">
                      Confidence Score: {(prediction.confidence_score * 100).toFixed(1)}%
                    </Typography>
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          )}
        </Grid>
      </Grid>
    </Box>
  );
};

export default Predictions; 