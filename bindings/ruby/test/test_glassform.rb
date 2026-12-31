# frozen_string_literal: true

require "minitest/autorun"
require_relative "../lib/glassform"

class TestGlassform < Minitest::Test
  # Written by `cargo run --release --example scenes ... --raw` (see bindings/test.sh).
  def test_matches_rust
    cases = Dir[File.join(ENV.fetch("GLASSFORM_CASES"), "*.json")]
    assert_equal 41, cases.size
    cases.each do |path|
      base = path.delete_suffix(".json")
      drawn = Glassform.render(File.binread("#{base}.in"), 720, 480, File.read(path))
      assert drawn == File.binread("#{base}.out"), base
    end
  end

  def test_leaves_the_input_alone
    pixels = ("\0" * (100 * 60 * 4)).freeze
    drawn = Glassform.render(pixels, 100, 60, { shapes: [{ x: 20, y: 20, w: 60, h: 20 }] })
    refute drawn == pixels.b, "nothing was drawn"
    assert pixels.count("^\0").zero?, "the input changed"
  end

  def test_errors
    pixels = "\0" * (100 * 60 * 4)
    [[pixels, 101, 60, "{}"], [pixels, 100, 60, "{"], [pixels, 100, 60, "{}\0"], [pixels, -100, -60, "{}"]].each do |arguments|
      error = assert_raises(Glassform::Error) { Glassform.render(*arguments) }
      refute_empty error.message
    end
  end
end
