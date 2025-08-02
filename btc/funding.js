const bitcoin = require('bitcoinjs-lib');
const { ECPairFactory } = require('ecpair');
const ecc = require('tiny-secp256k1');
const MempoolAPI = require('../api/mempool.js');

const ECPair = ECPairFactory(ecc);

/**
 * Collects UTXOs and funds a target address
 * @param {Object} options
 * @param {String} options.senderWIF - Private key of sender address in WIF format
 * @param {String} options.targetAddress - Address to send funds to
 * @param {Number} options.amount - Amount to send in satoshis
 * @param {Number} options.feeRate - Fee rate in sat/vB (default: 5)
 * @param {String} options.network - Network: 'regtest' | 'testnet' | 'bitcoin' (default: 'testnet')
 * @param {Array} options.utxos - Array of UTXOs to use for funding
 * @param {String} options.changeAddress - Address to send change to (defaults to sender address)
 * @returns {Object} Transaction details
 * @returns {String} returns.rawTx - Raw transaction hex to broadcast
 * @returns {Number} returns.fee - Fee paid in satoshis
 * @returns {Number} returns.change - Change amount in satoshis
 */
function fundAddress(options) {
  const {
    senderWIF,
    targetAddress,
    amount,
    feeRate = 5,
    network = 'testnet',
    utxos,
    changeAddress
  } = options;

  // Validate required parameters
  if (!senderWIF || !targetAddress || !amount || !utxos) {
    throw new Error('Missing required parameters: senderWIF, targetAddress, amount, utxos');
  }

  if (!Array.isArray(utxos) || utxos.length === 0) {
    throw new Error('UTXOs must be a non-empty array');
  }

  // Create keypair from WIF
  const senderKeypair = ECPair.fromWIF(senderWIF, bitcoin.networks[network]);
  
  // Get sender address for change (if not specified)
  const senderAddress = changeAddress || bitcoin.payments.p2wpkh({
    pubkey: senderKeypair.publicKey,
    network: bitcoin.networks[network]
  }).address;

  // Calculate total available funds from UTXOs
  const totalInputValue = utxos.reduce((sum, utxo) => sum + utxo.value, 0);
  
  if (totalInputValue < amount) {
    throw new Error(`Insufficient funds. Available: ${totalInputValue} sats, Required: ${amount} sats`);
  }

  // Estimate transaction size and fee
  // Base size: 4 bytes version + 4 bytes locktime = 8 bytes
  // Inputs: 32 bytes hash + 4 bytes index + 1 byte script length + ~107 bytes witness + 4 bytes sequence = ~148 bytes per input
  // Outputs: 8 bytes value + 1 byte script length + 34 bytes address = 43 bytes per output
  const inputCount = utxos.length;
  const outputCount = 2; // target + change
  const estimatedSize = 8 + (inputCount * 148) + (outputCount * 43);
  const estimatedFee = estimatedSize * feeRate;
  
  // Calculate change amount
  const changeAmount = totalInputValue - amount - estimatedFee;
  
  if (changeAmount < 0) {
    throw new Error(`Insufficient funds after fees. Available: ${totalInputValue} sats, Required: ${amount + estimatedFee} sats`);
  }

  // Create PSBT
  const psbt = new bitcoin.Psbt({ network: bitcoin.networks[network] });

  // Add inputs
  utxos.forEach((utxo, index) => {
    psbt.addInput({
      hash: utxo.txid,
      index: utxo.vout,
      witnessUtxo: {
        script: bitcoin.payments.p2wpkh({
          pubkey: senderKeypair.publicKey,
          network: bitcoin.networks[network]
        }).output,
        value: utxo.value
      }
    });
  });

  // Add outputs
  psbt.addOutput({
    address: targetAddress,
    value: amount
  });

  // Add change output (if any)
  if (changeAmount > 546) { // Dust threshold
    psbt.addOutput({
      address: senderAddress,
      value: changeAmount
    });
  }

  // Sign all inputs
  utxos.forEach((utxo, index) => {
    psbt.signInput(index, senderKeypair);
  });

  // Finalize and extract transaction
  psbt.finalizeAllInputs();
  const rawTx = psbt.extractTransaction().toHex();

  // Calculate actual fee
  const actualFee = totalInputValue - amount - (changeAmount > 546 ? changeAmount : 0);

  return {
    rawTx,
    fee: actualFee,
    change: changeAmount > 546 ? changeAmount : 0,
    inputCount,
    outputCount: changeAmount > 546 ? 2 : 1,
    totalInput: totalInputValue,
    amount,
    network
  };
}

/**
 * Helper function to validate and format UTXOs
 * @param {Array} utxos - Array of UTXO objects
 * @returns {Array} Formatted UTXOs
 */
function validateUTXOs(utxos) {
  if (!Array.isArray(utxos)) {
    throw new Error('UTXOs must be an array');
  }

  return utxos.map((utxo, index) => {
    if (!utxo.txid || typeof utxo.vout !== 'number' || typeof utxo.value !== 'number') {
      throw new Error(`Invalid UTXO at index ${index}: missing txid, vout, or value`);
    }
    
    return {
      txid: utxo.txid,
      vout: utxo.vout,
      value: utxo.value
    };
  });
}

/**
 * Helper function to select UTXOs for funding (simple greedy algorithm)
 * @param {Array} utxos - Available UTXOs
 * @param {Number} targetAmount - Amount needed
 * @param {Number} feeRate - Fee rate in sat/vB
 * @returns {Array} Selected UTXOs
 */
function selectUTXOs(utxos, targetAmount, feeRate = 5) {
  // Sort UTXOs by value (descending)
  const sortedUtxos = [...utxos].sort((a, b) => b.value - a.value);
  
  let selectedUtxos = [];
  let totalValue = 0;
  
  for (const utxo of sortedUtxos) {
    selectedUtxos.push(utxo);
    totalValue += utxo.value;
    
    // Estimate if we have enough
    const inputCount = selectedUtxos.length;
    const outputCount = 2; // target + change
    const estimatedSize = 8 + (inputCount * 148) + (outputCount * 43);
    const estimatedFee = estimatedSize * feeRate;
    const requiredAmount = targetAmount + estimatedFee;
    
    if (totalValue >= requiredAmount) {
      break;
    }
  }

  console.log(totalValue, targetAmount);
  if (totalValue < targetAmount) {
    throw new Error(`Insufficient UTXOs. Total available: ${totalValue} sats, Required: ${targetAmount} sats`);
  }
  
  return selectedUtxos;
}

/**
 * Send Bitcoin to a recipient address
 * @param {Object} options
 * @param {String} options.senderWIF - Private key of sender in WIF format
 * @param {String} options.recipientAddress - Address to send funds to
 * @param {Number} options.amount - Amount to send in satoshis
 * @param {String} options.network - Network: 'regtest' | 'testnet' | 'bitcoin' (default: 'testnet')
 * @param {Number} options.feeRate - Fee rate in sat/vB (optional, will fetch from mempool if not provided)
 * @returns {Promise<Object>} Transaction result
 * @returns {String} returns.txid - Transaction ID
 * @returns {String} returns.rawTx - Raw transaction hex
 * @returns {Object} returns.status - Transaction status
 * @returns {Number} returns.fee - Fee paid in satoshis
 */
async function sendBitcoin(options) {
  const {
    senderWIF,
    recipientAddress,
    amount,
    network = 'testnet',
    feeRate
  } = options;

  // Validate required parameters
  if (!senderWIF || !recipientAddress || !amount) {
    throw new Error('Missing required parameters: senderWIF, recipientAddress, amount');
  }

  // Initialize mempool API client
  const mempool = new MempoolAPI();

  try {
    // Step 1: Get fee rate (fetch from API if not provided)
    let currentFeeRate = feeRate;
    if (!currentFeeRate) {
      const feesResult = await mempool.getFees();
      
      if (!feesResult.success) {
        throw new Error(`Failed to fetch fees: ${feesResult.error}`);
      }
      
      currentFeeRate = feesResult.data.halfHourFee;
    }

    // Step 2: Get sender address from WIF
    const senderKeypair = ECPair.fromWIF(senderWIF, bitcoin.networks[network]);
    const senderAddress = bitcoin.payments.p2wpkh({
      pubkey: senderKeypair.publicKey,
      network: bitcoin.networks[network]
    }).address;

    // Step 3: Fetch UTXOs for sender address
    const utxosResult = await mempool.getUTXOs(senderAddress);
    
    if (!utxosResult.success) {
      throw new Error(`Failed to fetch UTXOs: ${utxosResult.error}`);
    }

    const utxoData = utxosResult.data;

    if (utxoData.count === 0) {
      throw new Error('No UTXOs found for sender address');
    }

    // Step 4: Select UTXOs for funding
    const selectedUtxos = selectUTXOs(utxoData.utxos, amount, currentFeeRate);

    // Step 5: Build and sign transaction
    const fundingOptions = {
      senderWIF: senderWIF,
      targetAddress: recipientAddress,
      amount: amount,
      feeRate: currentFeeRate,
      network: network,
      utxos: selectedUtxos
    };

    const transactionResult = fundAddress(fundingOptions);

    // Step 6: Submit transaction to network
    const submitResult = await mempool.submitTransaction(transactionResult.rawTx);
    
    if (!submitResult.success) {
      throw new Error(`Failed to submit transaction: ${submitResult.error}`);
    }

    // Step 7: Get transaction status
    const statusResult = await mempool.getTransactionStatus(submitResult.data.txid);

    return {
      txid: submitResult.data.txid,
      rawTx: transactionResult.rawTx,
      status: statusResult.data,
      fee: transactionResult.fee,
      amount: amount,
      senderAddress: senderAddress,
      recipientAddress: recipientAddress,
      network: network
    };

  } catch (error) {
    throw error;
  }
}

module.exports = {
  fundAddress,
  validateUTXOs,
  selectUTXOs,
  sendBitcoin
}; 