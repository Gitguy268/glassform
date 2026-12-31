# frozen_string_literal: true

Gem::Specification.new do |spec|
  spec.name = "glassform"
  spec.version = "0.1.0"
  spec.summary = "Apple-style liquid glass drawn onto RGBA pixels"
  spec.authors = ["Lucas Van De Weerd"]
  spec.homepage = "https://github.com/Gitguy268/glassform"
  spec.license = "MIT"
  spec.required_ruby_version = ">= 2.6"
  spec.files = ["lib/glassform.rb", "README.md"]
  # Ruby 3.5 no longer ships it by default.
  spec.add_dependency "fiddle"
end
