export interface ApiError {
  code: string;
  /** Human copy that says what to do next. */
  message: string;
  field?: string;
  /** PUBLISH_BLOCKED: what to fix, per section. */
  blockers?: { section: string; message: string }[];
  /** REMOVES_REPLIES: the events the party has replied to. */
  removedReplies?: { invitationId: string; response: string }[];
}

/** What clients receive: the same `success` and `statusCode` as a success response. */
export interface ApiErrorResponse extends ApiError {
  success: false;
  statusCode: number;
}
