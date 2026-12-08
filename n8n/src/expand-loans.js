const response = $input.first().json;
const loans = Array.isArray(response.loans) ? response.loans : [];
return loans.map((loan) => ({ json: loan }));
