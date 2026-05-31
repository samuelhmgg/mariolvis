const mongoose = require('mongoose');

const dbConnection = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log(' TAMOS ACTIVOS EN MONGODB COMPASS');
    } catch (error) {
        console.error(' Error de conexión a la base de datos:', error);
        throw new Error('Error a la hora de iniciar la base de datos');
    }
};

module.exports = { dbConnection };
