import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAvailability, createQuoteFromMcp, getQuoteStatusForMcp } from "@/lib/quotes";
import { mcpCheckAvailabilityShape, mcpCreateQuoteShape, mcpGetQuoteStatusShape } from "@/lib/validation";

type McpContext = {
  ownerId: string;
  appUrl: string;
};

function jsonText(payload: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
  };
}

function toolError(code: string, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: code, message }, null, 2) }],
  };
}

function safeError(error: unknown): { code: string; message: string } {
  // QuoteFlowError and MoneyError carry safe, user-facing validation messages.
  if (error instanceof Error && (error.name === "QuoteFlowError" || error.name === "MoneyError")) {
    const code = "code" in error && typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "VALIDATION_ERROR";
    return { code, message: error.message.slice(0, 300) };
  }
  if (error instanceof Error && error.name === "ZodError") {
    return { code: "VALIDATION_ERROR", message: "One or more inputs are invalid. Check the field formats and try again." };
  }
  // Never expose database errors, stack traces or credentials to the model.
  return { code: "REQUEST_FAILED", message: "QuoteFlow could not complete the request. Check the inputs and try again." };
}

async function touchMcpUsage(ownerId: string, toolName: string): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin
      .from("profiles")
      .update({ mcp_last_used_at: new Date().toISOString(), mcp_last_tool: toolName })
      .eq("id", ownerId);
  } catch {
    // Usage telemetry must never break a tool call.
  }
}

export function buildQuoteFlowMcpServer(ctx: McpContext): McpServer {
  const server = new McpServer(
    { name: "quoteflow", version: "1.0.0" },
    {
      instructions: [
        "QuoteFlow is a quotation and event booking manager for Indian event service businesses (INR only).",
        "When a user asks for a quotation: first call check_availability with the event date, then call create_quote with every service item.",
        "unit_price is in Indian Rupees (major units), e.g. 35000 means ₹35,000.00. Never send pre-computed totals or discounts; QuoteFlow calculates all totals on its servers.",
        "Omitted discount_percentage, tax_rate and advance_percentage default to 0. Never assume GST applies unless the user explicitly specifies a tax rate.",
        "Creating a quotation only saves a DRAFT. It does not reserve the date, publish the quote, or confirm a booking. Only the business owner can edit, publish, accept payments and confirm bookings in QuoteFlow.",
        "After creating a draft, tell the user the quote number, grand total, required advance, any availability warning, and the editor_url.",
        "Use get_quote_status for status, payment or outstanding-balance questions. Accept either the quote_id UUID or the quote_number (for example QF-2612-0001).",
      ].join("\n"),
    }
  );

  server.registerTool(
    "check_availability",
    {
      title: "Check event date availability",
      description:
        "Check whether the authenticated business already has a CONFIRMED booking on an event date (YYYY-MM-DD). Draft, published and accepted quotations do not reserve a date. Only one confirmed event per calendar date is allowed.",
      inputSchema: mcpCheckAvailabilityShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ event_date }) => {
      try {
        const result = await checkAvailability(ctx.ownerId, event_date);
        await touchMcpUsage(ctx.ownerId, "check_availability");
        return jsonText(result);
      } catch (error) {
        const safe = safeError(error);
        return toolError(safe.code, safe.message);
      }
    }
  );

  server.registerTool(
    "create_quote",
    {
      title: "Create a draft quotation",
      description:
        "Create and save a DRAFT quotation in QuoteFlow for the authenticated business. QuoteFlow validates inputs, calculates subtotal, discount, tax, grand total and required advance, checks date availability, and returns the quotation number, authoritative totals, any availability warning and the editor URL. Creating a draft does not reserve the event date. Amounts are in INR; unit_price is in rupees.",
      inputSchema: mcpCreateQuoteShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await createQuoteFromMcp(
          ctx.ownerId,
          {
            client_name: args.client_name,
            client_contact: args.client_contact,
            event_name: args.event_name,
            event_date: args.event_date,
            event_venue: args.event_venue,
            items: args.items,
            discount_percentage: args.discount_percentage,
            tax_rate: args.tax_rate,
            advance_percentage: args.advance_percentage,
            validity_days: args.validity_days,
            payment_terms: args.payment_terms,
            notes: args.notes,
          },
          ctx.appUrl
        );
        await touchMcpUsage(ctx.ownerId, "create_quote");
        return jsonText(result);
      } catch (error) {
        const safe = safeError(error);
        return toolError(safe.code, safe.message);
      }
    }
  );

  server.registerTool(
    "get_quote_status",
    {
      title: "Get quotation status and balance",
      description:
        "Get the current status, authoritative grand total, required advance, manually recorded payments, outstanding balance and booking status for one of the authenticated business's quotations. Accepts the quote_id UUID returned by create_quote or the quote_number.",
      inputSchema: mcpGetQuoteStatusShape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ quote_id }) => {
      try {
        const result = await getQuoteStatusForMcp(ctx.ownerId, quote_id, ctx.appUrl);
        if (!result) {
          return toolError("QUOTE_NOT_FOUND", "No quotation with that ID or number exists for this business.");
        }
        await touchMcpUsage(ctx.ownerId, "get_quote_status");
        return jsonText(result);
      } catch (error) {
        const safe = safeError(error);
        return toolError(safe.code, safe.message);
      }
    }
  );

  return server;
}
