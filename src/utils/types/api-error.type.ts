export interface ApiError {
  code: string;
  /** Human copy that says what to do next. */
  message: string;
  field?: string;
  /** PUBLISH_BLOCKED: what to fix, per section. */
  blockers?: { section: string; message: string }[];
  /** REMOVES_REPLIES: the events the party has replied to. */
  removedReplies?: { invitationId: string; response: string }[];
  /** `PHONE_MISMATCH` for an account with no phone: it can add the invited number. */
  canAddPhone?: boolean;
  /** ALREADY_REPLIED: where the fresh edit link went, masked (only the contact that was typed). */
  sentTo?: {
    channel: 'whatsapp' | 'sms' | 'email';
    phoneEnding?: string;
    emailHint?: string;
  };
  /** Seconds until it can be tried again (ALREADY_REPLIED over the resend limit). */
  retryAfter?: number;
  /** MAINTENANCE: free text such as "about 20 minutes". */
  until?: string;
  /** UPDATE_REQUIRED: the oldest build that still works, and where to get a newer one. */
  required?: string;
  storeUrl?: string;
}

/** What clients receive: the same `success` and `statusCode` as a success response. */
export interface ApiErrorResponse extends ApiError {
  success: false;
  statusCode: number;
}
