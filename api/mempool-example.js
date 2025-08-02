const MempoolAPI = require('./mempool');

/**
 * Example usage of the Mempool.space API
 * This demonstrates all the main functionality of the API client
 */
async function demonstrateMempoolAPI() {
    console.log('🚀 Mempool.space API Demo\n');
    
    // Initialize the API client
    const mempool = new MempoolAPI();
    
    // Example Bitcoin address (this is a test address - replace with real address)
    const testAddress = 'tb1pzgycsfnrxymcxt4wewfzq2eak6v6pvrndzxpczgd2hng8t36hhqsfpl2wj';
    
    // Example transaction ID (this is a real transaction - replace with your own)
    const exampleTxid = '0xa1075db55d416d3ca202f85bc4e44f7a3e7e5f28e3b7e7e5f28e3b7e7e5f28e3b';
    
    try {
        const fees = await mempool.getFees();
        console.log(fees);

        const utxos = await mempool.getUTXOs(testAddress);
        console.log(utxos);

        const tx = await mempool.getTransaction(exampleTxid);
        console.log(tx);

        const balance = await mempool.getBalance(testAddress);
        console.log(balance);
    } catch (error) {
        console.error('💥 Unexpected error during demo:', error.message);
    }
}

/**
 * Utility function to test a specific API method
 * @param {string} method - Method name to test
 * @param {Array} args - Arguments to pass to the method
 */
async function testSpecificMethod(method, args = []) {
    const mempool = new MempoolAPI();
    
    try {
        console.log(`🧪 Testing method: ${method}`);
        const result = await mempool[method](...args);
        
        if (result.success) {
            console.log('✅ Success:', JSON.stringify(result.data, null, 2));
        } else {
            console.log('❌ Error:', result.error);
        }
    } catch (error) {
        console.error('💥 Unexpected error:', error.message);
    }
}

// Export functions for use in other modules
module.exports = {
    demonstrateMempoolAPI,
    testSpecificMethod
};

// Run the demo if this file is executed directly
if (require.main === module) {
    demonstrateMempoolAPI();
} 