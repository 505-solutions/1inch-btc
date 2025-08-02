const bitcoin = require('bitcoinjs-lib');
const crypto = require('crypto');
const { ECPairFactory } = require('ecpair');
const ecc = require('tiny-secp256k1');

const ECPair = ECPairFactory(ecc);

// Network configuration
const NETWORKS = {
  regtest: bitcoin.networks.regtest,
  testnet: bitcoin.networks.testnet,
  bitcoin: bitcoin.networks.bitcoin
};

// Default configuration
const DEFAULT_CONFIG = {
  network: 'regtest',
  feeRate: 1,
  expirationOffset: 3600 // 1 hour default
};

class HTLCBuilder {
  constructor(network = 'regtest') {
    this.network = network;
    this.bitcoinNetwork = NETWORKS[network];
    if (!this.bitcoinNetwork) {
      throw new Error(`Unsupported network: ${network}`);
    }
  }

  /**
   * Extract public key hash from bech32 address
   */
  extractPubKeyHash(address) {
    try {
      return bitcoin.address.fromBech32(address).data;
    } catch (error) {
      throw new Error(`Invalid bech32 address: ${address}`);
    }
  }

  /**
   * Build witness script for HTLC
   */
  buildWitnessScript(recipientAddress, refundAddress, contractHash, expiration) {
    const recipientHash = this.extractPubKeyHash(recipientAddress);
    const refundHash = this.extractPubKeyHash(refundAddress);
    const OPS = bitcoin.script.OPS;

    return bitcoin.script.compile([
      OPS.OP_IF,
      OPS.OP_SHA256,
      contractHash,
      OPS.OP_EQUALVERIFY,
      OPS.OP_DUP,
      OPS.OP_HASH160,
      recipientHash,
      OPS.OP_ELSE,
      bitcoin.script.number.encode(expiration),
      OPS.OP_CHECKLOCKTIMEVERIFY,
      OPS.OP_DROP,
      OPS.OP_DUP,
      OPS.OP_HASH160,
      refundHash,
      OPS.OP_ENDIF,
      OPS.OP_EQUALVERIFY,
      OPS.OP_CHECKSIG,
    ]);
  }

  /**
   * Create HTLC contract
   */
  createContract(params) {
    const {
      recipientAddress,
      refundAddress,
      expiration
    } = params;

    if (!recipientAddress || !refundAddress) {
      throw new Error('Recipient and refund addresses are required');
    }

    const preimage = crypto.randomBytes(32);
    const contractHash = bitcoin.crypto.sha256(preimage);

    const expiryTime = expiration || (Math.floor(Date.now() / 1000) + DEFAULT_CONFIG.expirationOffset);
    const witnessScript = this.buildWitnessScript(recipientAddress, refundAddress, contractHash, expiryTime);

    const addr = bitcoin.payments.p2wsh({
      redeem: { output: witnessScript, network: this.bitcoinNetwork },
      network: this.bitcoinNetwork
    });

    return {
      recipientAddress,
      refundAddress,
      preimage: preimage.toString('hex'),
      contractHash: contractHash.toString('hex'),
      expiration: expiryTime,
      witnessScript: witnessScript.toString('hex'),
      htlcAddress: addr.address
    };
  }

  /**
   * Build transaction for HTLC redemption
   */
  buildRedemptionTransaction(params) {
    const {
      recipientWIF,
      witnessScript,
      txHash,
      value,
      feeRate = DEFAULT_CONFIG.feeRate,
      vout,
      preimage
    } = params;

    if (!recipientWIF || !witnessScript || !txHash || !value || vout === undefined || !preimage) {
      throw new Error('Missing required parameters for redemption');
    }

    const recipientKeypair = ECPair.fromWIF(recipientWIF, this.bitcoinNetwork);
    const recipientAddress = bitcoin.payments.p2wpkh({
      pubkey: recipientKeypair.publicKey,
      network: this.bitcoinNetwork
    }).address;

    const script = Buffer.from(witnessScript, 'hex');
    const scriptHash = bitcoin.crypto.sha256(script);
    const utxoScript = Buffer.concat([Buffer.from([0x00, 0x20]), scriptHash]);

    const psbt = new bitcoin.Psbt({ network: this.bitcoinNetwork });
    
    psbt.addInput({
      hash: txHash,
      index: vout,
      witnessScript: script,
      witnessUtxo: {
        script: utxoScript,
        value: value
      }
    });

    const fee = feeRate * 320;
    psbt.addOutput({
      address: recipientAddress,
      value: value - fee
    });

    psbt.signInput(0, recipientKeypair);

    const signature = psbt.data.inputs[0].partialSig[0].signature;
    const witnessStack = [
      signature,
      recipientKeypair.publicKey,
      Buffer.from(preimage, 'hex'),
      Buffer.from([0x01]),
      script
    ];

    const finalScriptWitness = this.serializeWitness(witnessStack);
    psbt.updateInput(0, { finalScriptWitness });

    return psbt.extractTransaction().toHex();
  }

  /**
   * Build transaction for HTLC refund
   */
  buildRefundTransaction(params) {
    const {
      refundWIF,
      witnessScript,
      txHash,
      value,
      feeRate = DEFAULT_CONFIG.feeRate,
      vout
    } = params;

    if (!refundWIF || !witnessScript || !txHash || !value || vout === undefined) {
      throw new Error('Missing required parameters for refund');
    }

    const refundKeypair = ECPair.fromWIF(refundWIF, this.bitcoinNetwork);
    const refundAddress = bitcoin.payments.p2wpkh({
      pubkey: refundKeypair.publicKey,
      network: this.bitcoinNetwork
    }).address;

    const script = Buffer.from(witnessScript, 'hex');
    const scriptHash = bitcoin.crypto.sha256(script);
    const utxoScript = Buffer.concat([Buffer.from([0x00, 0x20]), scriptHash]);

    const psbt = new bitcoin.Psbt({ network: this.bitcoinNetwork });
    
    psbt.addInput({
      hash: txHash,
      index: vout,
      witnessScript: script,
      witnessUtxo: {
        script: utxoScript,
        value: value
      }
    });

    psbt.addOutput({
      address: refundAddress,
      value: value - feeRate * 400
    });

    psbt.signInput(0, refundKeypair);

    const signature = psbt.data.inputs[0].partialSig[0].signature;
    const witnessStack = [
      signature,
      refundKeypair.publicKey,
      Buffer.from([]),
      script
    ];

    psbt.updateInput(0, { finalScriptWitness: this.serializeWitness(witnessStack) });

    return psbt.extractTransaction().toHex();
  }

  /**
   * Serialize witness stack
   */
  serializeWitness(witnessStack) {
    let serialized = Buffer.from([witnessStack.length]);
    for (const item of witnessStack) {
      serialized = Buffer.concat([serialized, Buffer.from([item.length]), item]);
    }
    return serialized;
  }
}

module.exports = {
  HTLCBuilder
};
