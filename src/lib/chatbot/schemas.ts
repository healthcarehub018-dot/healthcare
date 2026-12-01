import { z } from "zod";

/**
 * Server-side validation for everything that crosses the public chat API.
 * These schemas are intentionally conservative: they cap payload sizes before
 * any database or provider work happens.
 */

/** Hard ceiling regardless of admin configuration. */
export const ABSOLUTE_MAX_MESSAGE_LENGTH = 4000;
/** Hard ceiling for one request's conversation history. */
export const MAX_HISTORY_MESSAGES = 20;
/** Rough cap on the serialized request body. */
export const MAX_REQUEST_BYTES = 48 * 1024;

const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(ABSOLUTE_MAX_MESSAGE_LENGTH),
});

export const chatRequestSchema = z
  .object({
    messages: z.array(chatTurnSchema).min(1).max(MAX_HISTORY_MESSAGES),
    stream: z.boolean().optional().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.messages[value.messages.length - 1]?.role !== "user") {
      ctx.addIssue({
        code: "custom",
        message: "The last message must be from the user.",
      });
    }
  });

export function validateChatRequest(
  value: unknown,
  maxMessageLength: number
):
  | { success: true; data: z.infer<typeof chatRequestSchema> }
  | { success: false; error: string } {
  const limit = Math.min(
    Math.max(16, maxMessageLength || 0),
    ABSOLUTE_MAX_MESSAGE_LENGTH
  );
  const shaped = z
    .object({
      messages: z
        .array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string().min(1, "Message cannot be empty.").max(limit, {
              message: `Messages must be ${limit} characters or fewer.`,
            }),
          })
        )
        .min(1, "Message cannot be empty.")
        .max(MAX_HISTORY_MESSAGES, {
          message: "Conversation history is too long. Please start a new conversation.",
        }),
      stream: z.boolean().optional().default(true),
    })
    .superRefine((value, ctx) => {
      if (value.messages[value.messages.length - 1]?.role !== "user") {
        ctx.addIssue({
          code: "custom",
          message: "The last message must be from the user.",
        });
      }
    })
    .safeParse(value);

  if (!shaped.success) {
    return {
      success: false,
      error: shaped.error.issues[0]?.message || "Invalid request.",
    };
  }
  return { success: true, data: shaped.data };
}

export const leadSubmissionSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required.")
    .max(60, "First name is too long."),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required.")
    .max(60, "Last name is too long."),
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .max(200, "Email is too long.")
    .email("Enter a valid email address."),
  phone: z
    .string()
    .trim()
    .max(30, "Phone number is too long.")
    .optional()
    .or(z.literal("")),
  message: z
    .string()
    .trim()
    .max(600, "Please keep your message under 600 characters.")
    .optional()
    .or(z.literal("")),
  consent: z.literal(true, {
    message: "You must consent to be contacted.",
  }),
  confirmed: z.literal(true, {
    message: "Please confirm your details before submitting.",
  }),
  serviceSlug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9-]*$/, "Invalid service reference.")
    .optional()
    .or(z.literal("")),
});
