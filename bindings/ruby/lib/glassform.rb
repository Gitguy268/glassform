# frozen_string_literal: true

require "fiddle"
require "json"

# Apple-style liquid glass drawn onto RGBA pixels.
#
# Needs the glassform_ffi library: set GLASSFORM_LIBRARY to its path, or put it
# where the system looks for libraries.
module Glassform
  class Error < StandardError; end

  ERROR_SIZE = 512

  # Returns a copy of the pixels (a String of width * height * 4 bytes, 8-bit
  # sRGB RGBA) with the glass of the scene (a Hash or JSON text) on it.
  def self.render(pixels, width, height, scene)
    raise Error, "width and height must not be negative" if width.negative? || height.negative?

    text = scene.is_a?(String) ? scene : JSON.generate(scene)
    raise Error, "invalid scene: it holds a zero byte" if text.include?("\0")

    # Appending copies the bytes; `pixels.b` and `dup` would share them with the caller.
    result = String.new(capacity: pixels.bytesize) << pixels.b
    message = "\0".b * ERROR_SIZE
    code = function.call(result, result.bytesize, width, height, text, message, ERROR_SIZE)
    raise Error, message.unpack1("Z*").force_encoding(Encoding::UTF_8) unless code.zero?

    result
  end

  def self.function
    @function ||= begin
      extension = RUBY_PLATFORM.match?(/darwin/) ? "dylib" : "so"
      name = RUBY_PLATFORM.match?(/mswin|mingw/) ? "glassform_ffi.dll" : "libglassform_ffi.#{extension}"
      size = -Fiddle::TYPE_LONG_LONG
      size = -Fiddle::TYPE_LONG if Fiddle::SIZEOF_VOIDP == Fiddle::SIZEOF_LONG
      pointer = Fiddle::TYPE_VOIDP
      Fiddle::Function.new(Fiddle.dlopen(ENV.fetch("GLASSFORM_LIBRARY", name))["glassform_render"],
                           [pointer, size, size, size, pointer, pointer, size], Fiddle::TYPE_INT)
    end
  end
  private_class_method :function
end
