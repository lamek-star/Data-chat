import { describe, it, expect } from "vitest";
import { latestTransactionMessages, transactionPayload, transactionText, updatePayload } from "../../src/lib/transactionShare.js";
import { MAX_CHAT_IMAGE_CHARS, safeChatImage } from "../../src/lib/images.js";
import { messagePreview } from "../../src/notify.js";

const record = {
  id: "TXN-7",
  sender: "Abel",
  senderPhone: "+971500000000",
  receiver: "Hiwet",
  receiverPhone: "+291700000",
  from: "UAE",
  to: "Eritrea",
  amount: "250",
  currency: "USD",
  rate: "15",
  status: "Completed",
  handoffStatus: "Cash released",
  handoffAt: "2026-12-19T10:00:00.000Z",
  key: "SECRET-KEY-123",
  remark: "rent",
};

describe("automatic receiver-confirmed update", () => {
  it("carries the new status but never the security key", () => {
    const data = updatePayload(record);
    expect(data).toMatchObject({ reference: "TXN-7", status: "Completed", handoffStatus: "Cash released", update: true });
    expect(data).not.toHaveProperty("securityKey");
    expect(JSON.stringify(data)).not.toContain("SECRET-KEY-123");
    expect(transactionText(data)).not.toContain("SECRET-KEY-123");
    expect(transactionText(data)).toContain("Status: Completed (Cash released)");
  });

  it("a hand-shared card still includes the key, as before", () => {
    const data = transactionPayload(record);
    expect(data.securityKey).toBe("SECRET-KEY-123");
    expect(transactionText(data)).toContain("Security key: SECRET-KEY-123");
  });
});

describe("latest card per transfer", () => {
  it("picks the newest message for each reference", () => {
    const first = { id: "1", transaction: { reference: "TXN-7", status: "Pending" } };
    const other = { id: "2", transaction: { reference: "TXN-8", status: "Pending" } };
    const text = { id: "3", content: "hi" };
    const update = { id: "4", transaction: { reference: "TXN-7", status: "Completed", update: true } };
    const latest = latestTransactionMessages([first, other, text, update]);
    expect(latest.get("TXN-7")).toBe(update);
    expect(latest.get("TXN-8")).toBe(other);
    expect(latest.size).toBe(2);
  });
});

describe("photos in chat", () => {
  const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  it("shows inline JPEG, PNG and WebP pictures", () => {
    expect(safeChatImage(jpeg)).toBe(jpeg);
    expect(safeChatImage("data:image/png;base64,iVBORw0KGgo=")).toBeTruthy();
    expect(safeChatImage("data:image/webp;base64,UklGRg==")).toBeTruthy();
  });
  it("never loads a web address, script or SVG from another member's message", () => {
    for (const url of [
      "https://tracker.example/pixel.gif",
      "javascript:alert(1)",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:text/html;base64,PGgxPg==",
      `${jpeg}" onerror="x`,
      null,
      42,
    ])
      expect(safeChatImage(url)).toBeNull();
  });
  it("refuses a picture over the size limit", () => {
    expect(safeChatImage("data:image/jpeg;base64," + "A".repeat(MAX_CHAT_IMAGE_CHARS))).toBeNull();
  });
  it("previews as Photo, and an update as receiver confirmed", () => {
    expect(messagePreview({ imageUrl: jpeg, content: "Photo" })).toBe("Photo");
    expect(messagePreview({ transaction: { reference: "TXN-7", update: true } })).toBe("Transaction TXN-7: receiver confirmed");
  });
});
