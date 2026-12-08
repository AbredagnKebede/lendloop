const loan = $input.first().json;
const notification = {
  channel: "mock",
  to: loan.borrowerEmail,
  subject: "Please return " + loan.toolName,
  body: "Hi " + loan.borrowerName + ", " + loan.toolName + " was due " + loan.endDate + ".",
};
return [{ json: { ...loan, notification } }];
