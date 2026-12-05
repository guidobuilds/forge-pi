const args = process.argv.slice(2);
const state = process.env.FAKE_EVIDENCE_STATE ?? "passed";
process.stdout.write(
  `${JSON.stringify({
    state,
    checkId: "test",
    receiptPath: ".forge/evidence/demo/test/receipt.json",
  })}\n`,
);
process.exit(state === "failed" ? 1 : 0);
