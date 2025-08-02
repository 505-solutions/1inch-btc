const axios = require('axios');

/**
 * Mempool.space API client for Bitcoin operations
 * 
 * This class provides methods to interact with the mempool.space API:
 * - Fetch current fee rates
 * - Get UTXOs for a given address
 * - Submit transactions to the network
 * - Fetch transaction details by TXID
 */
class MempoolAPI {
    constructor(baseURL = 'https://mempool.space/testnet4/api') {
        this.baseURL = baseURL;
        this.client = axios.create({
            baseURL: this.baseURL,
            timeout: 30000, // 30 seconds timeout
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'btc-htlc/1.0.0'
            }
        });
    }

    /**
     * Fetch current fee rates from mempool.space
     * @returns {Promise<Object>} Fee rates for different confirmation targets
     */
    async getFees() {
        try {
            const response = await this.client.get('/v1/fees/recommended');
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get detailed fee information including fee rate ranges
     * @returns {Promise<Object>} Detailed fee information
     */
    async getDetailedFees() {
        try {
            const response = await this.client.get('/v1/fees/mempool-blocks');
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Fetch UTXOs for a given Bitcoin address
     * @param {string} address - Bitcoin address to get UTXOs for
     * @returns {Promise<Object>} UTXO information
     */
    async getUTXOs(address) {
        try {
            if (!address || typeof address !== 'string') {
                throw new Error('Valid Bitcoin address is required');
            }

            const response = await this.client.get(`/address/${address}/utxo`);
            
            // Transform the response to include more useful information
            const utxos = response.data.map(utxo => ({
                txid: utxo.txid,
                vout: utxo.vout,
                status: utxo.status,
                value: utxo.value,
                block_height: utxo.block_height,
                block_time: utxo.block_time,
                script_pubkey: utxo.script_pubkey,
                address: address
            }));

            return {
                success: true,
                data: {
                    address: address,
                    utxos: utxos,
                    total_value: utxos.reduce((sum, utxo) => sum + utxo.value, 0),
                    count: utxos.length
                },
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Submit a raw transaction to the Bitcoin network
     * @param {string} rawTx - Hex-encoded raw transaction
     * @returns {Promise<Object>} Transaction submission result
     */
    async submitTransaction(rawTx) {
        try {
            if (!rawTx || typeof rawTx !== 'string') {
                throw new Error('Valid raw transaction hex is required');
            }

            // Validate hex format
            if (!/^[0-9a-fA-F]+$/.test(rawTx)) {
                throw new Error('Raw transaction must be valid hex string');
            }

            const response = await this.client.post('/tx', rawTx, {
                headers: {
                    'Content-Type': 'text/plain'
                }
            });

            return {
                success: true,
                data: {
                    txid: response.data,
                    submitted_at: new Date().toISOString()
                },
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Fetch transaction details by TXID
     * @param {string} txid - Transaction ID (hex string)
     * @returns {Promise<Object>} Transaction details
     */
    async getTransaction(txid) {
        try {
            if (!txid || typeof txid !== 'string') {
                throw new Error('Valid transaction ID is required');
            }

            // Validate hex format
            if (!/^[0-9a-fA-F]{64}$/.test(txid)) {
                throw new Error('Transaction ID must be a valid 64-character hex string');
            }

            const response = await this.client.get(`/tx/${txid}`);
            
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get transaction status and confirmation information
     * @param {string} txid - Transaction ID
     * @returns {Promise<Object>} Transaction status
     */
    async getTransactionStatus(txid) {
        try {
            if (!txid || typeof txid !== 'string') {
                throw new Error('Valid transaction ID is required');
            }

            const response = await this.client.get(`/tx/${txid}/status`);
            
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get raw transaction hex by TXID
     * @param {string} txid - Transaction ID
     * @returns {Promise<Object>} Raw transaction hex
     */
    async getRawTransaction(txid) {
        try {
            if (!txid || typeof txid !== 'string') {
                throw new Error('Valid transaction ID is required');
            }

            const response = await this.client.get(`/tx/${txid}/hex`);
            
            return {
                success: true,
                data: {
                    txid: txid,
                    hex: response.data
                },
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get address information including balance and transaction count
     * @param {string} address - Bitcoin address
     * @returns {Promise<Object>} Address information
     */
    async getAddressInfo(address) {
        try {
            if (!address || typeof address !== 'string') {
                throw new Error('Valid Bitcoin address is required');
            }

            const response = await this.client.get(`/address/${address}`);
            
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get address transactions
     * @param {string} address - Bitcoin address
     * @returns {Promise<Object>} Address transactions
     */
    async getAddressTransactions(address) {
        try {
            if (!address || typeof address !== 'string') {
                throw new Error('Valid Bitcoin address is required');
            }

            const response = await this.client.get(`/address/${address}/txs`);
            
            return {
                success: true,
                data: {
                    address: address,
                    transactions: response.data,
                    count: response.data.length
                },
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get current mempool statistics
     * @returns {Promise<Object>} Mempool statistics
     */
    async getMempoolStats() {
        try {
            const response = await this.client.get('/mempool');
            
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }

    /**
     * Get recent mempool transactions
     * @returns {Promise<Object>} Recent mempool transactions
     */
    async getRecentMempoolTransactions() {
        try {
            const response = await this.client.get('/mempool/recent');
            
            return {
                success: true,
                data: response.data,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            return {
                success: false,
                error: error.message,
                timestamp: new Date().toISOString()
            };
        }
    }
}

module.exports = MempoolAPI; 