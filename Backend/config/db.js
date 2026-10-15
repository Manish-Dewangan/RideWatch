import mongoose from 'mongoose';
import config from './config.js';

let isConnectedToMongo = false;

export const connectDB = async () => {
  try {
    mongoose.set('strictQuery', false);
    const conn = await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000
    });
    isConnectedToMongo = true;
    console.log(`[DATABASE] Online MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    isConnectedToMongo = false;
    console.error(`[DATABASE ERROR] MongoDB Connection Failed (${config.mongoUri.replace(/:([^:@]+)@/, ':****@')}): ${error.message}`);
    throw error;
  }
};

export const getDBStatus = () => {
  return {
    connected: isConnectedToMongo,
    mode: isConnectedToMongo ? 'mongodb_online' : 'disconnected',
    targetUri: config.mongoUri.replace(/:([^:@]+)@/, ':****@')
  };
};

export const isConnected = () => isConnectedToMongo;

export default {
  connectDB,
  getDBStatus,
  isConnected
};
