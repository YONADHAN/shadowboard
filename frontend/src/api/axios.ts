import axios from 'axios';
import { installInterceptors } from './interceptors';

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

installInterceptors(apiClient);
