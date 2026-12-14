from PIL import Image

# Cap decoded image pixels globally to defend against decompression bombs (25 MP)
Image.MAX_IMAGE_PIXELS = 25_000_000
