import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  globalOtpAllowed,
  hashesMatch,
  ipOtpAllowed,
  isLiveSite,
  maskPhone,
  normalizePhone,
  otpAllowed,
  parseOwnerList,
  revealCodeInPreview,
  seatIsOpen,
} from "./phone.ts";

describe("phone seats", () => {
  it("treats an Indian mobile as +91 and refuses junk", () => {
    assert.equal(normalizePhone("98765 43210"), "+919876543210");
    assert.equal(normalizePhone("09876543210"), "+919876543210");
    assert.equal(normalizePhone("+1 415 555 2671"), "+14155552671");
    assert.equal(normalizePhone("12345"), null);
    assert.equal(normalizePhone("5876543210"), null);
  });

  it("opens the read only for a paid seat", () => {
    assert.equal(seatIsOpen("active"), true);
    assert.equal(seatIsOpen("free"), false);
  });

  it("never shows the code once texting is connected or the site is deployed", () => {
    assert.equal(revealCodeInPreview({ smsConfigured: false, deployed: false }), true);
    assert.equal(revealCodeInPreview({ smsConfigured: true, deployed: false }), false);
    assert.equal(revealCodeInPreview({ smsConfigured: false, deployed: true }), false);
  });

  it("limits how often a number can ask", () => {
    assert.equal(otpAllowed(0, null), "ok");
    assert.equal(otpAllowed(1, 10), "wait");
    assert.equal(otpAllowed(1, 45), "ok");
    assert.equal(otpAllowed(5, 90), "hour");
  });

  it("compares hashes without a length leak on equal strings", () => {
    assert.equal(hashesMatch("abc", "abc"), true);
    assert.equal(hashesMatch("abc", "abd"), false);
    assert.equal(hashesMatch("abc", "ab"), false);
  });

  it("treats a Vercel or production process as a live site", () => {
    assert.equal(isLiveSite({}), false);
    assert.equal(isLiveSite({ vercel: "1" }), true);
    assert.equal(isLiveSite({ nodeEnv: "production" }), true);
    assert.equal(isLiveSite({ projectId: "proj" }), true);
  });

  it("stops a connection, and the whole site, from asking forever", () => {
    assert.equal(ipOtpAllowed(7), "ok");
    assert.equal(ipOtpAllowed(8), "ip");
    assert.equal(globalOtpAllowed(39), true);
    assert.equal(globalOtpAllowed(40), false);
  });

  it("reads operator numbers and masks a seat", () => {
    assert.deepEqual(parseOwnerList("9876543210, +1 415 555 2671"), ["+919876543210", "+14155552671"]);
    assert.deepEqual(parseOwnerList(""), []);
    assert.equal(maskPhone("+919876543210"), "+91 •••• 3210");
    assert.equal(maskPhone("+14155552671"), "+1 •••• 2671");
  });
});
