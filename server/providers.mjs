const phone = (value) => /^\+[1-9]\d{7,14}$/.test(value ?? '') ? value : ''
const chat = (value) => /^[1-9]\d{0,19}$/.test(value ?? '') ? value : ''

export function createProviders(env, request = fetch) {
  const token = /^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN ?? '') ? env.TELEGRAM_BOT_TOKEN : ''
  const account = /^AC[a-f\d]{32}$/i.test(env.TWILIO_ACCOUNT_SID ?? '') ? env.TWILIO_ACCOUNT_SID : ''
  const from = phone(env.TWILIO_FROM_NUMBER)
  const recipients = {
    Primary: { Telegram: chat(env.TELEGRAM_FAMILY_CHAT_ID), SMS: phone(env.TWILIO_FAMILY_PHONE_NUMBER) },
    Backup: { Telegram: chat(env.TELEGRAM_BACKUP_CHAT_ID), SMS: phone(env.TWILIO_BACKUP_PHONE_NUMBER) },
  }
  const smsReady = Boolean(account && env.TWILIO_AUTH_TOKEN && from)
  const channels = Object.fromEntries(Object.entries(recipients).map(([stage, recipient]) => [stage, {
    Telegram: Boolean(token && recipient.Telegram),
    SMS: Boolean(smsReady && recipient.SMS),
  }]))

  async function telegram(method, body, signal = AbortSignal.timeout(10000)) {
    const response = await request(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    })
    const data = await response.json()
    if (!response.ok || !data.ok) throw new Error('Telegram request failed')
    return data.result
  }

  async function twilio(path, body) {
    const auth = Buffer.from(`${account}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')
    const response = await request(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages${path}.json`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Basic ${auth}` }, body,
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('SMS request failed')
    return response.json()
  }

  function smsStatus(status) {
    if (['failed', 'undelivered', 'canceled'].includes(status)) return 'failed'
    if (['sent', 'delivered'].includes(status)) return 'sent'
    return 'submitted'
  }

  return {
    channels,
    caregiverPhone: phone(env.CARECIRCLE_CAREGIVER_PHONE),
    telegram,
    canPoll: channels.Primary.Telegram || channels.Backup.Telegram,
    async send(channel, stage, text, incidentId) {
      const recipient = recipients[stage][channel]
      if (channel === 'Telegram') {
        const result = await telegram('sendMessage', {
          chat_id: recipient, text,
          reply_markup: { inline_keyboard: [[{ text: 'I’m checking', callback_data: `care:${incidentId}` }]] },
        })
        if (typeof result?.message_id !== 'number') throw new Error('Telegram delivery not confirmed')
        return { status: 'sent', receipt: { chat: recipient, message: result.message_id } }
      }
      const result = await twilio('', new URLSearchParams({ From: from, To: recipient, Body: text }))
      if (!/^SM[a-f\d]{32}$/i.test(result.sid ?? '')) throw new Error('SMS submission not confirmed')
      return { status: smsStatus(result.status), receipt: { sid: result.sid } }
    },
    async getSmsStatus(sid) {
      return smsStatus((await twilio(`/${sid}`)).status)
    },
    authorizedChat(id) {
      return Boolean(id && [recipients.Primary.Telegram, recipients.Backup.Telegram].includes(id))
    },
  }
}
