// src/app.js
const AWS = require("aws-sdk");

// DynamoDB DocumentClient
const docClient = new AWS.DynamoDB.DocumentClient();
const TABLE_NAME = process.env.TABLE_NAME;

// Helper: generate random short code
function generateCode(length = 7) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

exports.handler = async (event) => {
  try {
    const method = event.httpMethod;
    const path = event.path || "";

    if (method === "POST" && path.endsWith("/url")) {
      return await handleCreateUrl(event);
    } else if (method === "GET" && event.pathParameters?.code) {
      return await handleRedirect(event);
    }

    return {
      statusCode: 404,
      body: JSON.stringify({ message: "Not Found" }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error" }),
    };
  }
};

// POST /url
// Body: { "url": "https://example.com" }
async function handleCreateUrl(event) {
  const body = JSON.parse(event.body || "{}");
  const longUrl = body.url;

  if (!longUrl) {
    return {
      statusCode: 400,
      body: JSON.stringify({ message: "Missing 'url' in request body" }),
    };
  }

  // generate unique code (retry if collision)
  let code;
  let exists = true;
  while (exists) {
    code = generateCode();
    const res = await docClient
      .get({ TableName: TABLE_NAME, Key: { code } })
      .promise();
    exists = !!res.Item;
  }

  const item = {
    code,
    longUrl,
    createdAt: new Date().toISOString(),
  };

  await docClient
    .put({
      TableName: TABLE_NAME,
      Item: item,
    })
    .promise();

  const baseUrl = `https://${event.requestContext.domainName}${event.requestContext.path.replace(
    /\/url$/,
    ""
  )}`;

  return {
    statusCode: 201,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shortUrl: `${baseUrl}/${code}`,
      code,
      longUrl,
    }),
  };
}

// GET /{code}
async function handleRedirect(event) {
  const code = event.pathParameters.code;

  const res = await docClient
    .get({
      TableName: TABLE_NAME,
      Key: { code },
    })
    .promise();

  if (!res.Item) {
    return {
      statusCode: 404,
      body: JSON.stringify({ message: "Short URL not found" }),
    };
  }

  const longUrl = res.Item.longUrl;

  // 301 redirect to original URL
  return {
    statusCode: 301,
    headers: {
      Location: longUrl,
    },
    body: "",
  };
}
