"use client";

import { useState, type FormEvent } from "react";
import LiquidButton from "@/components/LiquidButton";
import GlassDrawer from "@/components/ui/GlassDrawer";
import { profile } from "@/data/portfolioData";
import { toast } from "@/lib/toast";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Field = "name" | "email" | "message";
type Values = Record<Field, string>;
const empty: Values = { name: "", email: "", message: "" };

function validate(values: Values) {
  const errors: Partial<Values> = {};
  if (!values.name.trim()) errors.name = "Add your name.";
  if (!emailPattern.test(values.email.trim())) errors.email = "Enter an email like name@domain.com.";
  if (values.message.trim().length < 10) errors.message = "Write at least 10 characters.";
  return errors;
}

export default function MessageDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [values, setValues] = useState(empty);
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? validate(values) : {};

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const invalid = Object.keys(validate(values))[0];
    if (invalid) {
      (event.currentTarget.elements.namedItem(invalid) as HTMLElement | null)?.focus();
      return;
    }
    // There is no mail backend, so hand the finished draft to the visitor's client.
    const subject = encodeURIComponent(`Project enquiry from ${values.name.trim()}`);
    const body = encodeURIComponent(`${values.message.trim()}\n\n${values.name.trim()}\n${values.email.trim()}`);
    window.location.href = `mailto:${profile.email}?subject=${subject}&body=${body}`;
    toast("Opening your email app");
    onClose();
  }

  const field = (name: Field) => ({
    id: `message-${name}`,
    name,
    value: values[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `message-${name}-error` : undefined,
    onChange: (event: { target: { value: string } }) =>
      setValues((previous) => ({ ...previous, [name]: event.target.value })),
  });
  const error = (name: Field) =>
    errors[name] && <p className="field-error" id={`message-${name}-error`}>{errors[name]}</p>;

  return (
    <GlassDrawer open={open} onClose={onClose} labelledBy="message-title" className="drawer--narrow">
      <h2 id="message-title">Send a message</h2>
      <p className="message-note">This opens a finished draft in your email app.</p>
      <form className="message-form" noValidate onSubmit={submit}>
        <label htmlFor="message-name">Name</label>
        <input type="text" autoComplete="name" data-autofocus {...field("name")} />
        {error("name")}
        <label htmlFor="message-email">Email</label>
        <input type="email" autoComplete="email" {...field("email")} />
        {error("email")}
        <label htmlFor="message-message">Message</label>
        <textarea rows={6} {...field("message")} />
        {error("message")}
        <LiquidButton type="submit">Open draft</LiquidButton>
      </form>
    </GlassDrawer>
  );
}
