export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface MessageData {
  message: string;
}
