# Beta testing: owner checklist

How North Signal Studio handles volunteers who sign up at `/beta/`. Timerline for Android is the only campaign. Keep tester records, signup emails and credentials out of this repository, public files and test evidence.

## Before launch

1. **Mailbox.** Using only accounts you control, send a complete signup from at least two outside email services: one with the email link, one by copying the message. Confirm both arrive readable, and note whether they land in the inbox or spam. Reply to each and confirm the reply arrives. Confirm two-factor authentication is on for the studio mailbox.
2. **Retention.** The owner approved these periods on 2027-01-01. `privacy.html` states the same ones; changing either needs new approval:

   | Record | Kept for |
   | --- | --- |
   | Declined, withdrawn or unanswered requests | 30 days after the last message |
   | Testers and feedback | 90 days after the test ends |
   | Testers who leave the test early, and their feedback | 30 days after the last message |
   | Future invitation list | Until withdrawn, or 24 months after the last invitation |

3. **Deletion.** Practice a withdrawal and a deletion request with synthetic signups, following the steps below. Keep only redacted proof. Proton may hold its own backups for a time; do not promise otherwise.
4. **Google Play.** Re-check the [production access requirements](https://support.google.com/googleplay/android-developer/answer/14151465) and the [closed test setup](https://support.google.com/googleplay/android-developer/answer/9845334).

## Every day during the campaign

Check the inbox and the spam folder, and rescue genuine requests. Reply to every genuine request: the page cannot confirm that an email arrived.

## Screen every request before enrolling anyone

1. The email is complete and plausible as a Google Play account address. If it differs from the sending address, confirm it with the applicant.
2. The 14-day participation and feedback agreement is clearly given. If it is missing or unclear, ask by email and wait for a clear yes.
3. The product is `timerline-android`, and there are no signs of spam. Do not open unexpected links or attachments.
4. It is not a duplicate. Match by Play email and use the latest clear answer. Do not merge different Google accounts.
5. Future invitations count only if the applicant chose them. Missing means no.
6. Record the result privately as accepted, waiting for applicant, or declined, with the date.

Add only accepted applicants to the Play Console list. For each, keep only: signup date, agreement, consent version and future choice, screening result, invitation, confirmed opt-in, feedback and withdrawal. Delete expired records on schedule.

## Recruit and run the test

1. Aim for about 20–25 genuine volunteers. Confirm that each is available.
2. Add accepted applicants to the closed-testing email list, then send the official opt-in link and short guidance. Write to people individually; never show one applicant's address to another.
3. Ask testers to install Timerline, use its main features, report issues and stay opted in.
4. Send a check-in and a short feedback request about a week in.
5. Watch Play Console. It is the only authority for at least 12 testers opted in for 14 continuous days. Staggered starts count only when at least 12 of those periods overlap enough. Opting out restarts that tester's count. Replace anyone who drops out.

A signup is not an enrollment, an enrollment is not an opt-in, and none of them proves the Google Play requirement is met. Never claim it from signup counts.

## Withdrawals

As soon as you read a withdrawal, before replying:

1. Remove the person from future invitations immediately. The 30-day retention period never delays this.
2. If they are leaving the current test, remove them from the Play Console list.

Then confirm by reply. Keep the withdrawal emails for 30 days after the last message, only as a record of the request, then delete them. Never use them to contact the person again.

If they left the current test, delete their tester records and feedback 30 days after the last message too.

## Deletion requests

If someone asks for their information to be deleted, do it as soon as you read the request. No retention period applies.

1. Remove them from future invitations and the Play Console list.
2. Delete their entry and feedback from your private records.
3. Delete their other emails from the inbox, spam and sent mail, then from trash. Keep only the deletion request for now.
4. Reply to the request with a short confirmation. Then delete the request and the confirmation from the inbox, spam and sent mail, then from trash.
5. Search for both their Play email and their sending address. Nothing should be left.

## Close recruitment

Publish a reviewed change that removes the home page and Timerline links and replaces the signup on `/beta/` with a closed notice. The home page change needs the portfolio approvals renewed. Keep answering requests that still arrive, because copied messages and open pages keep working.

## Changing the page

If the wording of either checkbox changes, update `CONSENT_VERSION` in `beta/beta.js`, the fill-in message in `beta/index.html`, and the expected messages in `scripts/portfolio-accessibility.mjs`. The tests fail if they disagree.
