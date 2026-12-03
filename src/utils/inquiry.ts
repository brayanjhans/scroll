export interface InquiryPayload {
  name: string;
  email: string;
  message: string;
}

export interface InquiryValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof InquiryPayload, string>>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateInquiryForm(
  payload: InquiryPayload
): InquiryValidationResult {
  const errors: Partial<Record<keyof InquiryPayload, string>> = {};

  if (!payload.name.trim()) {
    errors.name = 'Please share your name.';
  }

  const trimmedEmail = payload.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Please enter an email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (payload.message.trim().length < 8) {
    errors.message = 'Tell us a little about what you are growing.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
