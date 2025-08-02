const { sendBitcoin } = require('../btc/funding.js');

// Example usage function
async function testFundingExample(senderWIF, recipientAddress, amountSats = 50000) {
  try {
    const result = await sendBitcoin({
      senderWIF: senderWIF,
      recipientAddress: recipientAddress,
      amount: amountSats,
      network: 'testnet'
    });

    console.log('Transaction ID:', result.txid);
    console.log('Fee paid:', result.fee, 'sats');
    console.log('Amount sent:', result.amount, 'sats');
    console.log('Status:', result.status);

  } catch (error) {
    throw error;
  }
}

// Helper function to run the example with error handling
async function runExample() {
  const senderWIF = process.argv[2];
  const recipientAddress = process.argv[3];
  const amountSats = process.argv[4] ? parseInt(process.argv[4]) : 50000;

  if (!senderWIF || !recipientAddress) {
    console.error('Usage: node tests/funding-example.js <sender_wif> <recipient_address> [amount_sats]');
    process.exit(1);
  }

  try {
    await testFundingExample(senderWIF, recipientAddress, amountSats);
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

// Export the main function and run if this file is executed directly
module.exports = { testFundingExample };

if (require.main === module) {
  runExample();
} 