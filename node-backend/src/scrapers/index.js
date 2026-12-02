const remoteOkClient = require('./remoteOkClient');

// Every scraper, keyed by its source name. Add new sources here.
const allScrapers = {
  [remoteOkClient.SOURCE_NAME]: remoteOkClient.fetchRemoteOkAPI,
};

module.exports = { allScrapers };
