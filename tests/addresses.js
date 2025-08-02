const bitcoin = require('bitcoinjs-lib');
const { ECPairFactory } = require('ecpair');
const ecc = require('tiny-secp256k1');
const fs = require('fs');
const path = require('path');

const ECPair = ECPairFactory(ecc);

const NETWORK = 'regtest';
const STORAGE_FILE = path.join(__dirname, 'htlc_data.json');

class Addresses {
  constructor() {
    this.maker = null;
    this.taker = null;
    this.loadPersistentData();
  }

  // Load persistent data from file
  loadPersistentData() {
    try {
      if (fs.existsSync(STORAGE_FILE)) {
        const data = JSON.parse(fs.readFileSync(STORAGE_FILE, 'utf8'));
        this.maker = data.maker;
        this.taker = data.taker;
        this.htlcData = data.htlcData;
        console.log('✅ Loaded persistent data from storage');
      }
    } catch (error) {
      console.log('⚠️  No existing data found, will create new addresses');
    }
  }

  // Save data to persistent storage
  savePersistentData() {
    const data = {
      maker: this.maker,
      taker: this.taker,
      htlcData: this.htlcData
    };
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(data, null, 2));
    console.log('💾 Data saved to persistent storage');
  }

  // Create maker and taker addresses with WIF private keys
  createAddresses() {
    console.log('\n🔑 Creating maker and taker addresses...');
    
    // Create maker (Alice - the one who locks funds)
    const makerKeypair = ECPair.makeRandom({ network: bitcoin.networks.regtest });
    const makerAddress = bitcoin.payments.p2wpkh({
      pubkey: makerKeypair.publicKey,
      network: bitcoin.networks[NETWORK]
    }).address;

    this.maker = {
      address: makerAddress,
      wif: makerKeypair.toWIF(),
      publicKey: makerKeypair.publicKey.toString('hex')
    };

    // Create taker (Bob - the one who can claim with preimage)
    const takerKeypair = ECPair.makeRandom({ network: bitcoin.networks.regtest });
    const takerAddress = bitcoin.payments.p2wpkh({
      pubkey: takerKeypair.publicKey,
      network: bitcoin.networks[NETWORK]
    }).address;

    this.taker = {
      address: takerAddress,
      wif: takerKeypair.toWIF(),
      publicKey: takerKeypair.publicKey.toString('hex')
    };

    console.log('✅ Maker (Alice):', this.maker.address);
    console.log('✅ Taker (Bob):', this.taker.address);
    
    this.savePersistentData();
    return { maker: this.maker, taker: this.taker };
  }
}