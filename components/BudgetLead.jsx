"use client";

import { useState } from "react";
import BudgetScale from "@/components/BudgetScale";
import EnquiryForm from "@/components/EnquiryForm";

// The budget tool with a way to act on it: "send me plots in this budget".
// The form opens under the tool and carries the budget on the slider.
export default function BudgetLead({ items }) {
  const [budget, setBudget] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <>
      <BudgetScale items={items} onBudget={setBudget} />
      {open ? null : (
        <p className="hm-budget-ask">
          <button type="button" className="cw-btn cw-btn-accent" onClick={() => setOpen(true)}>Send me plots in this budget</button>
          <span>An adviser will send you what is for sale within {budget || "your budget"}.</span>
        </p>
      )}
      {open ? (
        <EnquiryForm
          source="budget"
          title={`plots within ${budget}`}
          lead="Leave your details and an adviser will send you the plots for sale that fit this budget."
          hint="Where would you like the land, and what is it for? (optional)"
          consentFor="land for sale"
          context={`Budget: ${budget}`}
        />
      ) : null}
    </>
  );
}
