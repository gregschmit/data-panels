# A small Rails application with Rails REST Framework, for the live tests of data-panels. It has
# the same records as the mock API in `dev/mock-api.js`: users, teams and emails. A user can also
# have a profile, which the API takes only as nested attributes.
#
# The database is a file in `tmp`, made again at each start.

require "bundler/setup"
require "fileutils"

require "rails"
require "active_record/railtie"
require "action_controller/railtie"
# Rails REST Framework 2.0 asks each model for its attachments.
require "active_storage/engine"
require "action_cable/engine"
require "rest_framework"

DATABASE = File.expand_path("tmp/harness.sqlite3", __dir__)
FileUtils.mkdir_p(File.dirname(DATABASE))
FileUtils.rm_f(Dir["#{DATABASE}*"])
ENV["DATABASE_URL"] = "sqlite3:#{DATABASE}"

class HarnessApp < Rails::Application
  config.root = __dir__
  config.load_defaults(8.1)
  config.eager_load = false
  config.secret_key_base = "harness"
  config.hosts.clear
  config.logger = Logger.new($stderr)
  # Active Storage is loaded for Rails REST Framework only.
  config.active_storage.variant_processor = :disabled
  config.log_level = ENV.fetch("LOG_LEVEL", "warn").to_sym
  # Answer an error as the API does in production, not with a page for the developer.
  config.consider_all_requests_local = false
  # Action Cable answers at `/cable`, and needs no other service.
  config.action_cable.cable = { "adapter" => "async" }
end

# The classes below need the application's routes and settings, so it starts first.
Rails.application.initialize!

class ApplicationRecord < ActiveRecord::Base
  primary_abstract_class
end

class Team < ApplicationRecord
  has_and_belongs_to_many :users

  validates :name, presence: true
end

class Email < ApplicationRecord
  belongs_to :user

  validates :email, presence: true
end

class Profile < ApplicationRecord
  belongs_to :user
end

class User < ApplicationRecord
  STATUS_OPTS = {
    "" => "Unknown",
    "online" => "Online",
    "offline" => "Offline",
    "busy" => "Busy",
  }.freeze

  belongs_to :manager, class_name: "User", optional: true
  has_and_belongs_to_many :teams
  has_many :emails, dependent: :destroy
  has_one :profile, dependent: :destroy
  # A write of a user can make, change and remove its emails and its profile.
  accepts_nested_attributes_for :emails, allow_destroy: true
  accepts_nested_attributes_for :profile, allow_destroy: true

  validates :login, presence: true, uniqueness: true
  validates :age, numericality: { greater_than_or_equal_to: 0 }, allow_nil: true
  validates :status, inclusion: { in: STATUS_OPTS.keys }

  # Tell the panels that listen (see `UsersChannel`).
  after_create_commit { tell("create") }
  after_update_commit { tell("update") }
  after_destroy_commit { tell("destroy") }

  def tell(action)
    ActionCable.server.broadcast("users", { action: action, id: id })
  end
end

module ApplicationCable
  class Connection < ActionCable::Connection::Base
  end

  class Channel < ActionCable::Channel::Base
  end
end

# Says which user changed, and how: `{ action, id }`.
class UsersChannel < ApplicationCable::Channel
  def subscribed
    stream_from "users"
  end
end

class ApiController < ActionController::Base
  include RESTFramework::Controller

  def index_content
    { message: "The Rails REST Framework harness of data-panels." }
  end
end

module Api
  class UsersController < ApiController
    self.model = User
    self.fields = {
      config: {
        status: { options: User::STATUS_OPTS },
        manager: { fields: [ :id, :login ] },
        teams: { fields: [ :id, :name ] },
        emails: { fields: [ :id, :email, :is_primary ] },
        profile: { fields: [ :id, :bio ] },
      },
    }
    self.include_association_count = true
    # `DELETE` on the list deletes the records whose keys the body names.
    self.bulk = true

    add_action(:ping, :get, type: :collection)
    add_action(:promote, :post, type: :member)

    def ping
      render_api({ message: "pong" })
    end

    def promote
      user = get_record
      user.update!(is_admin: true)
      render_api({ message: "#{user.login} is now an admin." })
    end
  end

  class TeamsController < ApiController
    self.model = Team
    self.fields = [ :id, :name ]
  end

  class EmailsController < ApiController
    self.model = Email
    self.fields = [ :id, :user_id, :email, :is_primary ]
  end

  # The first user, as a resource that is one record.
  class AccountController < ApiController
    self.model = User
    self.singular = true
    self.fields = [ :id, :login, :name, :is_admin, :age, :status ]

    def get_record
      User.order(:id).first!
    end
  end
end

Rails.application.routes.draw do
  # Close the connections of Action Cable, as a server does when it starts again.
  hangup = lambda do |_env|
    ActionCable.server.connections.each(&:close)
    [ 204, {}, [] ]
  end
  post "harness/hangup", to: hangup

  # How Rails names the record of a nested error: not at all ("none"), or by its place in the
  # write ("order").
  index_errors = lambda do |env|
    mode = env["action_dispatch.request.path_parameters"][:mode]
    ActiveRecord.index_nested_attribute_errors = mode == "order" ? :nested_attributes_order : false
    [ 204, {}, [] ]
  end
  post "harness/index_errors/:mode", to: index_errors

  rest_resource :api

  namespace :api do
    rest_resource :account
    rest_resources :teams, :emails
    rest_resource :users do
      # The emails of one user, as a nested resource.
      rest_resource :emails
    end
  end
end

ActiveRecord::Schema.verbose = false
ActiveRecord::Schema.define do
  create_table :teams do |t|
    t.string :name, null: false, default: ""
  end

  create_table :users do |t|
    t.string :login, null: false, default: "", index: { unique: true }
    t.string :name, null: false, default: ""
    t.boolean :is_admin, null: false, default: false
    t.integer :age
    t.decimal :balance, precision: 10, scale: 2
    t.string :status, null: false, default: ""
    t.date :last_reviewed_on
    t.references :manager, foreign_key: { to_table: :users, on_delete: :nullify }
    t.timestamps
  end

  create_table :teams_users, id: false do |t|
    t.references :team, null: false, foreign_key: { on_delete: :cascade }
    t.references :user, null: false, foreign_key: { on_delete: :cascade }
    t.index [ :team_id, :user_id ], unique: true
  end

  create_table :emails do |t|
    t.references :user, null: false, foreign_key: { on_delete: :cascade }
    t.string :email, null: false, default: ""
    t.boolean :is_primary, null: false, default: false
  end

  create_table :profiles do |t|
    t.references :user, null: false, foreign_key: { on_delete: :cascade }, index: { unique: true }
    t.string :bio, null: false, default: ""
  end
end

# The same 57 users as the mock API.
FIRST_NAMES = %w[Alice Bob Carol Dave Erin Frank Grace Heidi Ivan].freeze
LAST_NAMES = %w[Smith Jones Nguyen Garcia Kim Okafor Rossi].freeze

teams = %w[Support Sales Engineering Design].map { |name| Team.create!(name: name) }
57.times do |i|
  first = FIRST_NAMES[i % FIRST_NAMES.size]
  login = "#{first.downcase}#{i + 1}"
  user = User.create!(
    login: login,
    name: "#{first} #{LAST_NAMES[i % LAST_NAMES.size]}",
    is_admin: i % 5 == 0,
    age: 20 + ((i * 7) % 50),
    balance: ((i * 137.31) % 5000).round(2),
    status: User::STATUS_OPTS.keys[i % 4],
    last_reviewed_on: Date.new(2026, (i % 12) + 1, 15),
    created_at: Time.utc(2026, 1, 1, 9, 30) + i.days,
    manager_id: i.zero? ? nil : 1,
    teams: i % 3 == 0 ? [ teams[0], teams[2] ] : [ teams[i % teams.size] ],
  )
  user.emails.create!(email: "#{login}@example.com", is_primary: true)
  user.emails.create!(email: "#{login}@work.example")
end
