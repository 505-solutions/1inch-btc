const { execSync } = require('child_process');
const { HTLCBuilder } = require('../btc/htlc.js');
const { ECPairFactory } = require('ecpair');
const ecc = require('tiny-secp256k1');
const bitcoin = require('bitcoinjs-lib');

const ECPair = ECPairFactory(ecc);

async function runHTLCRefundFlow(senderWIF, recipientWIF) {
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

  // Create HTLC with 1 second expiry
  const htlcBuilder = new HTLCBuilder('regtest');
  const htlcParams = htlcBuilder.createContract({
    recipientAddress: recipientAddress,
    refundAddress: senderAddress,
    expiration: Math.floor(Date.now() / 1000) + 1 // 1 second from now
  });

  console.log("Created HTLC", htlcParams.htlcAddress, "Expiration (epoch):", parseInt(htlcParams.expiration, 10));
  console.log("Expiry:", new Date(htlcParams.expiration * 1000));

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
  const mineCommand = `bitcoin-cli -regtest generatetoaddress 15 $(bitcoin-cli -regtest getnewaddress)`;
  try {
    execSync(mineCommand);
  } catch (error) {
    console.error('Mining error:', error.message);
    console.error('Command:', mineCommand);
    throw error;
  }

  console.log("Mined block");

  // Set mock time to just after the HTLC expiry to enable refund
  const targetTime = parseInt(htlcParams.expiration, 10) + 10000;
  const setTimeCommand = `bitcoin-cli -regtest setmocktime ${targetTime}`;
  try {
    execSync(setTimeCommand);
    console.log(`Set mock time to ${targetTime} (${new Date(targetTime * 1000).toISOString()})`);
  } catch (error) {
    console.error('Error setting mock time:', error.message);
    throw error;
  }

  // Parse the output of `bitcoin-cli -regtest getblockchaininfo` and log mediantime and time as ints
  try {
    const blockchainInfoRaw = execSync('bitcoin-cli -regtest getblockchaininfo', { encoding: 'utf8' });
    const blockchainInfo = JSON.parse(blockchainInfoRaw);
    console.log('mediantime:', parseInt(blockchainInfo.mediantime, 10));
    console.log('time:', parseInt(blockchainInfo.time, 10));
  } catch (error) {
    console.error('Error fetching blockchain info:', error.message);
    throw error;
  }

  // Get transaction details for refund
  let utxoInfo;
  try {
    const utxoResult = execSync(
      `bitcoin-cli -regtest scantxoutset start '["addr(${htlcParams.htlcAddress})"]'`,
      { encoding: 'utf8' }
    );
    utxoInfo = JSON.parse(utxoResult);
    // console.log("UTXOs:", utxoInfo);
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

  // Create refund transaction
  const refundTxHex = htlcBuilder.buildRefundTransaction({
    refundWIF: senderWIF,
    witnessScript: htlcParams.witnessScript,
    txHash: txHash,
    value: htlcValue,
    feeRate: 1,
    vout: htlcVout
  });

  // Broadcast the refund transaction
  const broadcastCommand = `bitcoin-cli -regtest sendrawtransaction ${refundTxHex}`;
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
    contractHash: htlcParams.contractHash,
    expiry: htlcParams.expiration,
    fundingTxHash: txHash,
    refundTxHash: broadcastResult.trim()
  };
}

// Export for use as module
module.exports = { runHTLCRefundFlow };

// If run directly, expect WIFs as command line arguments
if (require.main === module) {
  const senderWIF = process.argv[2];
  const recipientWIF = process.argv[3];
  
  if (!senderWIF || !recipientWIF) {
    console.error('Usage: node tests/htlc-flow-refund.js <sender_wif> <recipient_wif>');
    process.exit(1);
  }

  runHTLCRefundFlow(senderWIF, recipientWIF)
    .then(result => {
      console.log('HTLC Refund Flow completed successfully:');
      console.log('Sender Address:', result.senderAddress);
      console.log('Recipient Address:', result.recipientAddress);
      console.log('HTLC Address:', result.htlcAddress);
      console.log('Contract Hash:', result.contractHash);
      console.log('Expiry:', new Date(result.expiry * 1000));
      console.log('Funding TX Hash:', result.fundingTxHash);
      console.log('Refund TX Hash:', result.refundTxHash);
    })
    .catch(error => {
      console.error('Error:', error.message);
      process.exit(1);
    });
} 