export const URL_REG = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export const DATA_URL_REG = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)(?:;[a-z]+=[a-z0-9-]+)*;base64,/i

export default {
  URL_REG,
  DATA_URL_REG
}
