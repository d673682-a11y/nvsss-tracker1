const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

let client = null;
let isReady = false;

function initializeWhatsApp() {
  console.log('📱 Initializing WhatsApp Web client...');

  // Initialize the client with LocalAuth to persist the session
  client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    }
  });

  client.on('qr', (qr) => {
    console.log('\n=============================================');
    console.log('📲 SCAN THIS QR CODE WITH WHATSAPP TO LINK📲');
    console.log('=============================================');
    qrcode.generate(qr, { small: true });
    console.log('=============================================\n');
  });

  client.on('ready', () => {
    console.log('✅ WhatsApp Web client is ready!');
    isReady = true;
  });

  client.on('auth_failure', msg => {
    console.error('❌ WhatsApp authentication failure:', msg);
  });

  client.on('disconnected', (reason) => {
    console.log('❌ WhatsApp was disconnected:', reason);
    isReady = false;
  });

  client.initialize();
}

/**
 * Sends a WhatsApp message to the specified phone number.
 * @param {string} phoneNumber - The phone number (e.g., '+1234567890' or '1234567890')
 * @param {string} message - The message body
 */
async function sendWhatsAppMessage(phoneNumber, message) {
  if (!client || !isReady) {
    console.log('⚠️ Cannot send WhatsApp message: Client is not ready yet.');
    return false;
  }

  try {
    // Format the number for whatsapp-web.js (must end with @c.us and have no + or spaces)
    const formattedNumber = phoneNumber.replace(/[^0-9]/g, '') + '@c.us';
    
    await client.sendMessage(formattedNumber, message);
    console.log(`💬 WhatsApp message sent successfully to ${phoneNumber}`);
    return true;
  } catch (error) {
    console.error(`❌ Failed to send WhatsApp message to ${phoneNumber}:`, error);
    return false;
  }
}

module.exports = {
  initializeWhatsApp,
  sendWhatsAppMessage,
  isReady: () => isReady
};
