/* eslint-disable no-unused-vars */
import sendGrid from "@sendgrid/mail";

export interface IMail {
  sendTextMail: (
    mailBody: sendGrid.MailDataRequired
    // eslint-disable-next-line @typescript-eslint/ban-types
  ) => Promise<sendGrid.ClientResponse | {} | undefined>;
}
