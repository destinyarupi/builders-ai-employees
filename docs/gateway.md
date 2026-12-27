# The sending gateway

The app never signs in to your mailbox. When you press **Approve and send**, it calls one web address that you control, and that address sends the email. Approved posts can take the same road. You can use the ready n8n workflow in this folder, or build your own with any tool that can receive a web request.

No gateway? Everything still works. You copy the text, send it yourself, and press "I sent it".

## Set it up

1. Make a long random key: `openssl rand -hex 32`
2. Put both values in `.env`, then restart with `docker compose up -d`:

```bash
GATEWAY_URL=https://your-n8n.example.com/webhook/ai-employees-gateway
GATEWAY_KEY=the-key-you-just-made
```

The address must start with `https://`. Plain `http://` is accepted only for your own computer and the Docker network.

### With n8n

You need a recent n8n version with data tables. It was tested on 2.50.

1. In n8n, make a new workflow and choose **Import from file**. Pick [`n8n-mail-gateway.json`](n8n-mail-gateway.json).
2. Open the first node, **The app calls here**, and create a *Header Auth* credential. The name is `X-Gateway-Key`, the value is your `GATEWAY_KEY`.
3. Pick your Gmail credential in the five nodes that talk to Gmail. It needs to read mail and send mail.
4. Publish the workflow and copy the production address of the first node into `GATEWAY_URL`.

Test it with a company you add yourself, with an email address that you own. Approve that draft and look at what arrives.

## The rules a gateway must follow

These four rules are what keeps a wrong email from leaving, or a right one from leaving twice.

1. **Check the key.** Refuse every call without the right `X-Gateway-Key`, with status 401 or 403.
2. **Write the `idempotency_key` down before you send.** If the same key comes again, never send again. Answer with the stored message id, or with `"unsure": true` if the first try never finished.
3. **Send the text exactly as it came.** Plain text, nothing added, no tracking.
4. **Say "sent" only with proof.** That is the message id from the mail service.

## Send an email

The app sends a `POST` with JSON. The headers are `X-Gateway-Key` and `Idempotency-Key` (the same value as in the body).

```json
{
  "action": "email.send",
  "version": 1,
  "idempotency_key": "3f0c5c1e-6a0e-4a54-9d7c-0f6f2f0f5a11",
  "account": "you@company.example",
  "to": "maya@northwind.example.com",
  "subject": "Quick note about your booking button",
  "text": "The full text, with your signature and footer.",
  "thread_id": null,
  "reply_to_message_id": null
}
```

- `account` is the address from your setup answers, or `null`. Refuse the call if it is not a mailbox you connected.
- `thread_id` and `reply_to_message_id` are values your gateway gave earlier. They are filled in for follow-ups and answers.

The answer decides what the app does next:

| Your gateway answers | What the app does |
| --- | --- |
| `{"ok": true, "message_id": "...", "thread_id": "..."}` | Marks it as sent |
| `{"ok": false, "error": "why"}` | Nothing was sent. The draft waits again and shows the reason |
| `{"ok": false, "unsure": true, "error": "why"}` | Asks you to look in your Sent folder. It never tries again by itself |
| Status 400, 401, 403, 404, 405, 413, 415, 422 or 429 | Same as "nothing was sent" |
| Another error status, a redirect, no message id, or no answer in 30 seconds | Same as "unsure" |

## Look for answers

Once an hour, and right before every follow-up, the app asks for new mail from the companies you wrote to.

```json
{
  "action": "email.search",
  "version": 1,
  "account": "you@company.example",
  "thread_ids": ["18c2f0a1b2c3d4e5"],
  "addresses": ["maya@northwind.example.com"],
  "domains": ["northwind.example.com"],
  "since": "2026-12-20T09:00:00.000Z"
}
```

Return every **received** email since that time that is in one of the threads, or comes from one of the addresses or domains. Include messages from mail servers about addresses that do not exist. Leave out what you sent yourself.

```json
{
  "ok": true,
  "truncated": false,
  "messages": [
    {
      "id": "18c2f0a1b2c3d4e6",
      "thread_id": "18c2f0a1b2c3d4e5",
      "from": "Maya Lin <maya@northwind.example.com>",
      "subject": "Re: Quick note about your booking button",
      "text": "Yes, please send it.",
      "received_at": "2026-12-21T10:12:00.000Z",
      "automatic": false
    }
  ]
}
```

- `automatic` is `true` when the headers say a machine wrote it, for example `Auto-Submitted: auto-replied`.
- Set `truncated` to `true` if you could not return everything. The app then sends no follow-ups, because it might have missed an answer.
- The whole answer may be 2 MB at most.

If the mailbox cannot be read, follow-ups wait and the page tells you why.

## An email that stays "unsure"

1. Look in the Sent folder of your mailbox.
2. If it is there, press **It arrived**.
3. If it is not there, press **It did not arrive** and approve again. The app uses the same key on purpose, so a good gateway still refuses a second copy.
4. If the n8n workflow keeps answering that it started before and never finished, open the data table `gateway_sent_keys`, delete the rows with that key, and approve again.

## Posts

The ready n8n workflow sends email only. It refuses posts, and that is fine: you copy a post and publish it yourself.

If your own gateway can publish, name the accounts it knows in `.env` and restart:

```bash
GATEWAY_POSTS=linkedin_personal,x_personal
```

The names are `linkedin_personal`, `linkedin_company`, `x_personal`, `x`, `threads`, `newsletter` and `website`. Instagram is not possible, because it needs a picture and the app sends text only.

Approve a post and it goes out at its planned time, within a minute or so. Until then you can take it back. If the app was off at that time, it still goes out when it starts again within 12 hours. Later than that, it comes back to you for a new time.

```json
{
  "action": "post.publish",
  "version": 1,
  "idempotency_key": "9b1f7a52-0a0f-4f0e-8a45-2f7d8d1c6e11",
  "platform": "linkedin_personal",
  "title": "Three questions",
  "text": "The full text, exactly as you approved it."
}
```

- `title` is only a name for your list. Print it for a `newsletter` or a `website`, and leave it out everywhere else.
- The four rules above count here too: check the key, never publish the same `idempotency_key` twice, change nothing, and say yes only with proof.

The answer is the same as for an email. `message_id` is the id of the post, and `url` is the link to it if you have one:

```json
{"ok": true, "message_id": "urn:li:share:7000000000000000000", "url": "https://www.linkedin.com/feed/update/urn:li:share:7000000000000000000"}
```

When nobody knows if a post is out, look at the account itself, then press **It is out** or **It is not out**.
