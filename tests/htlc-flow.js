const { execSync } = require('child_process');
const { HTLCBuilder } = require('../btc/htlc.js');
const { ECPairFactory } = require('ecpair');
const ecc = require('tiny-secp256k1');
const bitcoin = require('bitcoinjs-lib');

const ECPair = ECPairFactory(ecc);

async function runHTLCFlow(senderWIF, recipientWIF) {
  // Create addresses from WIFs
  const senderKeypair = ECPair.fromWIF(senderWIF, bitcoin.networks.regtest);
  const recipientKeypair = ECPair.fromWIF(recipientWIF, bitcoin.networks.regtest);
  
  const senderAddress = bitcoin.payments.p2wpkh({
    pubkey: senderKeypair.publicKey,
    network: bitcoin.networks.regtest,
  }).address;
  
  const recipientAddress = bitcoin.payments.p2wpkh({
    pubkey: recipientKeypair.publicKey,
    network: bitcoin.networks.regtest,
  }).address;

  console.log('Generated addresses:');
  console.log('Sender:', senderAddress);
  console.log('Recipient:', recipientAddress);

  // Create HTLC
  const htlcBuilder = new HTLCBuilder('regtest');
  const htlcParams = htlcBuilder.createContract({
    recipientAddress: recipientAddress,
    refundAddress: senderAddress
  });

  console.log("Created HTLC", htlcParams.htlcAddress);

  // Fund HTLC with 10 BTC
  const fundCommand = `bitcoin-cli -regtest -named sendtoaddress address=${htlcParams.htlcAddress} amount=10 fee_rate=1`;
  let txHash;
  try {
    const fundResult = execSync(fundCommand, { encoding: 'utf8' });
    txHash = fundResult.trim();
  } catch (error) {
    console.error('Funding error:', error.message);
    console.error('Command:', fundCommand);
    throw error;
  }


  console.log("Tx Hash:", txHash);

  // Mine a block to confirm the transaction
  const mineCommand = `bitcoin-cli -regtest generatetoaddress 1 $(bitcoin-cli -regtest getnewaddress)`;
  try {
    execSync(mineCommand);
  } catch (error) {
    console.error('Mining error:', error.message);
    console.error('Command:', mineCommand);
    throw error;
  }

  console.log("Mined block");

  // Get transaction details for redemption
  // Use scantxoutset to fetch UTXOs for the HTLC address
  let utxoInfo;
  try {
    const utxoResult = execSync(
      `bitcoin-cli -regtest scantxoutset start '["addr(${htlcParams.htlcAddress})"]'`,
      { encoding: 'utf8' }
    );
    utxoInfo = JSON.parse(utxoResult);
    console.log("UTXOs:", utxoInfo);
  } catch (error) {
    console.error('Error fetching UTXOs with scantxoutset:', error.message);
    throw error;
  }
  
  // Find the HTLC output
  let htlcVout = -1;
  let htlcValue = 0;
  for (let i = 0; i < utxoInfo.unspents.length; i++) {
    if (utxoInfo.unspents[i].txid === txHash) {
      htlcVout = utxoInfo.unspents[i].vout;
      htlcValue = Math.round(utxoInfo.unspents[i].amount * 100000000); // Convert to sats
      break;
    }
  }

  if (htlcVout === -1) {
    throw new Error('HTLC output not found in transaction');
  }

  // Create redemption transaction
  const redemptionTxHex = htlcBuilder.buildRedemptionTransaction({
    recipientWIF: recipientWIF,
    witnessScript: htlcParams.witnessScript,
    txHash: txHash,
    value: htlcValue,
    feeRate: 1,
    vout: htlcVout,
    preimage: htlcParams.preimage
  });

  // Broadcast the redemption transaction
  const broadcastCommand = `bitcoin-cli -regtest sendrawtransaction ${redemptionTxHex}`;
  let broadcastResult;
  try {
    broadcastResult = execSync(broadcastCommand, { encoding: 'utf8' });
  } catch (error) {
    console.error('Broadcast error:', error.message);
    console.error('Command:', broadcastCommand);
    throw error;
  }
  
  return {
    senderAddress,
    recipientAddress,
    htlcAddress: htlcParams.htlcAddress,
    preimage: htlcParams.preimage,
    contractHash: htlcParams.contractHash,
    fundingTxHash: txHash,
    redemptionTxHash: broadcastResult.trim()
  };
}

// Export for use as module
module.exports = { runHTLCFlow };

// If run directly, expect WIFs as command line arguments
if (require.main === module) {
  const senderWIF = process.argv[2];
  const recipientWIF = process.argv[3];
  
  if (!senderWIF || !recipientWIF) {
    console.error('Usage: node htlc-flow.js <sender_wif> <recipient_wif>');
    process.exit(1);
  }

  runHTLCFlow(senderWIF, recipientWIF)
    .then(result => {
      console.log('HTLC Flow completed successfully:');
      console.log('Sender Address:', result.senderAddress);
      console.log('Recipient Address:', result.recipientAddress);
      console.log('HTLC Address:', result.htlcAddress);
      console.log('Preimage:', result.preimage);
      console.log('Contract Hash:', result.contractHash);
      console.log('Funding TX Hash:', result.fundingTxHash);
      console.log('Redemption TX Hash:', result.redemptionTxHash);
    })
    .catch(error => {
      console.error('Error:', error.message);
      process.exit(1);
    });
} 